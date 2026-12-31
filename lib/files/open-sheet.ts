import { NOT_TEXT, OpenBody, oneSpace, spaces } from './open-body'
import type { Section } from './section'
import { oneLine, percent, shownNumber, tableText, type Row } from './table'
import { FileProblem } from './types'
import type { XmlToken } from './xml'

/** As many columns as Excel and LibreOffice have. What stands further on is an error in the file. */
const MOST_COLUMNS = 16_384
/** What is repeated stands once in the file, so a small one can say more cells than any memory has room for. */
const MOST_CELLS = 5_000_000

type Cell = { attributes: Record<string, string>; text: string }

/** The sheets of an OpenDocument spreadsheet in their order, each as a table, and after it what lies on the sheet. */
export function openSheetSections(tokens: Iterable<XmlToken>, wordsOf: (path: string) => string): Section[] {
  const sections: Section[] = []
  const cells = { left: MOST_CELLS }
  let sheet: OpenSheet | null = null
  let tables = 0 // a cell may have a table of its own
  for (const token of tokens) {
    if (token.kind === 'open' && token.name === 'table' && tables++ === 0) sheet = new OpenSheet(token.attributes['table:name'] ?? '', cells, wordsOf)
    else if (token.kind === 'close' && token.name === 'table' && --tables === 0) {
      if (sheet && !sheet.isOfAnotherFile) sections.push(sheet.section)
      sheet = null
    } else if (tables === 1) sheet?.take(token)
  }
  return sections
}

class OpenSheet {
  /** What a formula takes from another file is kept in this one like a sheet, but nobody sees it. */
  isOfAnotherFile = false
  private readonly rows: Row[] = []
  private readonly drawn: OpenBody
  private shapes = 0 // that are open, one inside the other
  private row = { number: 1, times: 1, cells: [] as string[], column: 0, filled: 0 }
  private cell: Cell | null = null
  private isParagraph = false

  constructor(private readonly name: string, private readonly cells: { left: number }, wordsOf: (path: string) => string) {
    this.drawn = new OpenBody(wordsOf)
  }

  get section(): Section {
    const text = tableText(this.rows)
    return { name: `sheet "${this.name}"`, contents: [...(text ? [{ text }] : []), ...this.drawn.contents] }
  }

  take(token: XmlToken): void {
    const isShape = token.kind !== 'text' && NOT_TEXT.has(token.name)
    if (isShape) this.shapes += token.kind === 'open' ? 1 : -1
    if (isShape || this.shapes > 0) this.drawn.take(token)
    else if (token.kind === 'text') {
      if (this.isParagraph) this.add(oneSpace(token.text))
    } else if (token.kind === 'open') this.open(token.name, token.attributes)
    else this.close(token.name)
  }

  private add(text: string): void {
    if (this.cell) this.cell.text += text
  }

  private open(name: string, attributes: Record<string, string>): void {
    if (name === 'table-source') this.isOfAnotherFile = true
    else if (name === 'table-row') this.row = { ...this.row, times: count(attributes['table:number-rows-repeated']), cells: [], column: 0, filled: 0 }
    else if (isCell(name)) this.cell = { attributes, text: '' }
    else if (name === 'p') this.isParagraph = true
    else if (name === 's') this.add(spaces(attributes))
    else if (name === 'tab' || name === 'line-break') this.add(' ')
  }

  private close(name: string): void {
    if (name === 'p') {
      this.isParagraph = false
      this.add(' ')
    } else if (isCell(name)) this.endCell()
    else if (name === 'table-row') this.endRow()
  }

  private endCell(): void {
    if (!this.cell) return
    const { row } = this
    const times = count(this.cell.attributes['table:number-columns-repeated'])
    const text = written(this.cell)
    if (text) {
      this.use(times)
      if (row.column + times > MOST_COLUMNS) throw new FileProblem('damaged')
      for (let n = 0; n < times; n++) row.cells[row.column + n] = text
      row.filled += times
    }
    row.column += times
    this.cell = null
  }

  private endRow(): void {
    const { number, times, cells, filled } = this.row
    if (filled > 0) {
      this.use(filled * times)
      for (let n = 0; n < times; n++) this.rows.push({ number: String(number + n), cells })
    }
    this.row = { number: number + times, times: 1, cells: [], column: 0, filled: 0 }
  }

  private use(cells: number): void {
    this.cells.left -= cells
    if (this.cells.left < 0) throw new FileProblem('damaged')
  }
}

const isCell = (name: string) => name === 'table-cell' || name === 'covered-table-cell' // the second is under one that is wider
const count = (repeated = '1') => Math.max(1, Number(repeated) || 1)

/** What a cell says, in the manner of the Excel reader: its value where it has one, because its text may be rounded. */
function written({ attributes, text }: Cell): string {
  const type = attributes['office:value-type']
  const number = parseFloat(attributes['office:value'])
  if (type === 'percentage' && Number.isFinite(number)) return percent(number)
  if ((type === 'float' || type === 'currency') && Number.isFinite(number)) return shownNumber(number, null, 0)
  if (type === 'boolean') return attributes['office:boolean-value'] === 'true' ? 'TRUE' : 'FALSE'
  const date = type === 'date' && /^(-?\d+-\d\d-\d\d)(?:T(\d\d:\d\d:\d\d))?/.exec(attributes['office:date-value'] ?? '')
  if (date) return date[2] ? `${date[1]} ${date[2]}` : date[1]
  const time = type === 'time' && /^PT(\d+)H(\d+)M(\d+)/.exec(attributes['office:time-value'] ?? '')
  if (time) return time.slice(1).map((part) => part.padStart(2, '0')).join(':')
  return oneLine(text).trim() || oneLine(attributes['office:string-value'] ?? '')
}
