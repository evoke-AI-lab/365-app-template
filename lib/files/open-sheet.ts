import { cellAllowance, type Allowance } from './allowance'
import { lengthText, momentText, WHOLE, type Moment } from './moment'
import { percent, shownNumber } from './number-format'
import { NOT_TEXT, OpenBody, oneSpace, spaces } from './open-body'
import { OpenFormats } from './open-format'
import { textOf, type Section, type Unread } from './section'
import { oneLine, remarksText, tableText, type Remark, type Row } from './table'
import { FileProblem } from './types'
import type { XmlToken } from './xml'

/** As many columns as Excel and LibreOffice have. What stands further on is an error in the file. */
const MOST_COLUMNS = 16_384

/**
 * For how many cells a row counts at least: with its number and its line it takes some 260 bytes of memory, whatever is in it. Five
 * million rows of one cell fit into 300 bytes of a file and took more than a gigabyte. A sheet with all the 1,048,576 rows there are is read.
 */
const LEAST_CELLS_OF_A_ROW = 4
/** What a row and a column say of the style of their cells. */
const DEFAULT_STYLE = 'table:default-cell-style-name'

type Cell = { attributes: Record<string, string>; text: string }

/**
 * The sheets of an OpenDocument spreadsheet in their order, each as a table, and after it what lies on the sheet. `styles` are those
 * that stand in a part of their own: the ones with a name. What is left out goes into `unread`.
 */
export function openSheetSections(
  tokens: Iterable<XmlToken>, styles: Iterable<XmlToken>, allowed: Allowance, unread: Set<Unread>, wordsOf: (path: string) => string,
): Section[] {
  const formats = new OpenFormats()
  for (const token of styles) formats.take(token)
  const sections: Section[] = []
  const cells = cellAllowance()
  let sheet: OpenSheet | null = null
  let tables = 0 // a cell may have a table of its own
  for (const token of tokens) {
    if (token.kind === 'open' && token.name === 'table' && tables++ === 0) {
      sheet = new OpenSheet(token.attributes['table:name'] ?? '', formats, cells, allowed, unread, wordsOf)
    } else if (token.kind === 'close' && token.name === 'table' && --tables === 0) {
      if (sheet && !sheet.isOfAnotherFile) sections.push(sheet.section)
      sheet = null
    } else if (tables === 1) sheet?.take(token)
    else if (tables === 0) formats.take(token) // the styles stand before the first sheet
  }
  return sections
}

class OpenSheet {
  /** What a formula takes from another file is kept in this one like a sheet, but nobody sees it. */
  isOfAnotherFile = false
  private readonly rows: Row[] = []
  private readonly drawn: OpenBody
  private readonly remarks: Remark[] = []
  private remark: OpenBody | null = null
  private shapes = 0 // that are open, one inside the other
  private readonly columns = new ColumnStyles()
  private row = { number: 1, times: 1, style: undefined as string | undefined, cells: [] as string[], column: 0, filled: 0 }
  private cell: Cell | null = null
  private isParagraph = false

  constructor(
    private readonly name: string, private readonly formats: OpenFormats, private readonly cells: Allowance, private readonly allowed: Allowance,
    private readonly unread: Set<Unread>, wordsOf: (path: string) => string,
  ) {
    this.drawn = new OpenBody(allowed, wordsOf)
  }

  get section(): Section {
    const text = tableText(this.rows, this.allowed)
    const remarks = remarksText(this.remarks)
    return { name: `sheet "${this.name}"`, contents: [...(text ? [{ text }] : []), ...this.drawn.contents, ...(remarks ? [{ text: remarks }] : [])] }
  }

  take(token: XmlToken): void {
    if (token.kind !== 'text' && NOT_TEXT.has(token.name)) {
      if (token.kind === 'open' && this.shapes++ === 0 && token.name === 'annotation') this.remark = new OpenBody(this.allowed)
      this.beside.take(token)
      if (token.kind === 'close' && --this.shapes === 0) this.endRemark()
    } else if (this.shapes > 0) this.beside.take(token)
    else if (token.kind === 'text') {
      if (this.isParagraph) this.add(oneSpace(token.text))
    } else if (token.kind === 'open') this.open(token.name, token.attributes)
    else this.close(token.name)
  }

  /** What stands in a cell and is not its text: a remark, or a shape of which the sheet has many. */
  private get beside(): OpenBody {
    return this.remark ?? this.drawn
  }

  private endRemark(): void {
    const text = textOf(this.remark?.comments ?? [])
    if (text) this.remarks.push({ row: this.row.number - 1, column: this.row.column, text })
    this.remark = null
  }

  private add(text: string): void {
    if (this.cell) this.cell.text += text
  }

  private open(name: string, attributes: Record<string, string>): void {
    if (name === 'table-source') this.isOfAnotherFile = true
    else if (name === 'table-column') this.columns.add(count(attributes['table:number-columns-repeated']), attributes[DEFAULT_STYLE])
    else if (name === 'table-row') {
      this.row = { ...this.row, times: count(attributes['table:number-rows-repeated']), style: attributes[DEFAULT_STYLE], cells: [], column: 0, filled: 0 }
    } else if (isCell(name)) this.cell = { attributes, text: '' }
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
    const { attributes } = this.cell
    const format = this.formats.of(attributes['table:style-name'] ?? row.style ?? this.columns.at(row.column))
    const type = attributes['office:value-type']
    if (type === 'currency' || (type === 'float' && format === 'unit')) this.unread.add('units')
    const text = written(this.cell, format === 'unit' ? undefined : format)
    if (text) {
      if (row.column + times > MOST_COLUMNS) throw new FileProblem('damaged')
      this.cells.take(times) // here, and not at the end of its row: in a broken file no row has one
      for (let n = 0; n < times; n++) row.cells[row.column + n] = text
      row.filled += times
    }
    row.column += times
    this.cell = null
  }

  private endRow(): void {
    const { number, times, cells, filled } = this.row
    if (filled > 0) {
      this.cells.take(Math.max(filled, LEAST_CELLS_OF_A_ROW) * times - filled) // those of the first time are counted
      for (let n = 0; n < times; n++) this.rows.push({ number: String(number + n), cells })
    }
    this.row = { number: number + times, times: 1, style: undefined, cells: [], column: 0, filled: 0 }
  }
}

/** The styles that the columns of a sheet give to their cells: LibreOffice says them only there when a whole column has one. */
class ColumnStyles {
  private readonly ranges: { end: number; style?: string }[] = []

  add(times: number, style?: string): void {
    this.ranges.push({ end: (this.ranges.at(-1)?.end ?? 0) + times, style })
  }

  at(column: number): string | undefined {
    let from = 0, to = this.ranges.length
    while (from < to) {
      const middle = (from + to) >> 1
      if (this.ranges[middle].end > column) to = middle
      else from = middle + 1
    }
    return this.ranges[from]?.style
  }
}

const isCell = (name: string) => name === 'table-cell' || name === 'covered-table-cell' // the second is under one that is wider
const count = (repeated = '1') => Math.max(1, Number(repeated) || 1)

/** What a cell says, in the manner of the Excel reader: its value where it has one, because its text may be rounded. */
function written({ attributes, text }: Cell, format: Moment | undefined): string {
  const type = attributes['office:value-type']
  const number = parseFloat(attributes['office:value'])
  if (type === 'percentage' && Number.isFinite(number)) return percent(number)
  if ((type === 'float' || type === 'currency') && Number.isFinite(number)) return shownNumber(number, null, 0)
  if (type === 'boolean') return attributes['office:boolean-value'] === 'true' ? 'TRUE' : 'FALSE'
  const moment = type === 'date' ? dateText(attributes['office:date-value'] ?? '', format) : type === 'time' ? timeText(attributes['office:time-value'] ?? '', format) : ''
  return moment || oneLine(text).trim() || oneLine(attributes['office:string-value'] ?? '')
}

/** `2026-12-31` or `2026-12-31T09:00:00`. Empty when it is neither. */
function dateText(value: string, shows = WHOLE): string {
  const [date, time = '00:00:00'] = value.replace(/Z$/, '').split('T')
  return momentText(Date.parse(`${date}T${time}Z`), shows)
}

/** `PT36H30M00S`. Without a format it is a length of time, which may be more than a day. */
function timeText(value: string, shows: Moment = { length: 'h:mm:ss', places: 3 }): string {
  const [, minus, days = 0, hours = 0, minutes = 0, seconds = 0] = /^(-?)P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(value) ?? []
  if (minus === undefined) return ''
  const ms = (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * (minus ? -1000 : 1000)
  return shows.length ? lengthText(ms, shows) : momentText(ms, { time: shows.time ?? 'h:mm:ss', places: shows.places })
}
