import type { OfficePackage } from './office-package'
import { tokensOf } from './xml'

type Shown = 'date' | 'time' | 'percent' | null
/** `drawings` are the parts with its pictures, charts and boxes of text. */
export type Sheet = { name: string; text: string; drawings: string[] }

export const WORKBOOK = 'xl/workbook.xml'

/** The number formats that Excel does not write down in a file, because each program knows them. */
const KNOWN_FORMATS: Record<number, Shown> = {
  9: 'percent', 10: 'percent', 14: 'date', 15: 'date', 16: 'date', 17: 'date', 18: 'time', 19: 'time', 20: 'time', 21: 'time', 22: 'date', 45: 'time', 46: 'time', 47: 'time',
}
const DAY_MS = 86_400_000
/** Day 0 of Excel's calendar, and the one of files that began on an old Mac. Its 29 February 1900 is why this is not the 31st. */
const DAY_0 = Date.UTC(1899, 11, 30), DAY_0_MAC = Date.UTC(1904, 0, 1)

/** The sheets of an Excel file in their order, each as a table: the letters of the columns, then a line for each row that has something. */
export function sheetsOf(file: OfficePackage): Sheet[] {
  const named = file.named(WORKBOOK)
  const strings = sharedStrings(file.xml('xl/sharedStrings.xml'))
  const formats = formatsOf(file.xml('xl/styles.xml'))
  let day0 = DAY_0
  const sheets: Sheet[] = []
  for (const token of tokensOf(file.xml(WORKBOOK))) {
    if (token.kind !== 'open') continue
    if (token.name === 'workbookPr' && /^(1|true)$/.test(token.attributes.date1904 ?? '')) day0 = DAY_0_MAC
    const path = token.name === 'sheet' ? named.get(token.attributes['r:id'] ?? '') : undefined
    if (!path) continue
    const { text, drawings } = tableOf(file.xml(path), { strings, formats, day0 })
    const beside = file.named(path)
    sheets.push({ name: token.attributes.name ?? '', text, drawings: drawings.flatMap((id) => beside.get(id) ?? []) })
  }
  return sheets
}

/** The cells of a sheet, and the ids of its drawings. */
function tableOf(xml: string, how: { strings: string[]; formats: Shown[]; day0: number }): { text: string; drawings: string[] } {
  const rows: { number: string; cells: string[] }[] = []
  const drawings: string[] = []
  let cell: { type: string; shown: Shown } = { type: '', shown: null }
  let column = -1
  let value = ''

  for (const token of tokensOf(xml)) {
    if (token.kind === 'text') {
      if (token.inside === 'v' || token.inside === 't') value += token.text
    } else if (token.kind === 'open') {
      const { name, attributes } = token
      if (name === 'drawing') drawings.push(attributes['r:id'] ?? '')
      else if (name === 'row') {
        rows.push({ number: attributes.r ?? String(rows.length + 1), cells: [] })
        column = -1
      } else if (name === 'c') {
        column = columnOf(attributes.r ?? '') ?? column + 1
        cell = { type: attributes.t ?? 'n', shown: how.formats[Number(attributes.s ?? 0)] ?? null }
        value = ''
      }
    } else if (token.name === 'c') {
      const text = written(value, cell, how).replace(/\s+/g, ' ')
      if (text) rows.at(-1)!.cells[column] = text
    }
  }

  const filled = rows.filter(({ cells }) => cells.length > 0)
  const columns = filled.reduce((most, { cells }) => Math.max(most, cells.length), 0)
  if (columns === 0) return { text: '', drawings }
  const line = (first: string, cells: string[]) => [first, ...Array.from(cells, (c) => c ?? '')].join('\t').trimEnd()
  const letters = line('', Array.from({ length: columns }, (_, n) => letterOf(n)))
  return { text: [letters, ...filled.map(({ number, cells }) => line(number, cells))].join('\n'), drawings }
}

/** A cell as Excel shows it, as nearly as it matters: a date is a number in the file, and so is a percentage. */
function written(value: string, { type, shown }: { type: string; shown: Shown }, { strings, day0 }: { strings: string[]; day0: number }): string {
  if (type === 's') return strings[Number(value)] ?? ''
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE'
  const number = Number(value)
  if (type !== 'n' || value === '' || !Number.isFinite(number)) return value
  if (shown === 'percent') return `${Number((number * 100).toPrecision(12))}%`
  if (shown) {
    const at = new Date(Math.round((day0 + number * DAY_MS) / 1000) * 1000)
    if (Number.isNaN(at.getTime())) return value
    const [date, time] = at.toISOString().slice(0, 19).split('T')
    if (shown === 'time' && number < 1) return time
    return number % 1 === 0 ? date : `${date} ${time}`
  }
  return String(Number(number.toPrecision(15))) // 0.1 + 0.2 is 0.30000000000000004 in the file, and 0.3 in Excel
}

function sharedStrings(xml: string): string[] {
  const strings: string[] = []
  let isReading = false // how to say a Japanese word, which stands beside it
  for (const token of tokensOf(xml)) {
    if (token.kind === 'text') {
      if (token.inside === 't' && !isReading) strings[strings.length - 1] += token.text
    } else if (token.name === 'si' && token.kind === 'open') strings.push('')
    else if (token.name === 'rPh') isReading = token.kind === 'open'
  }
  return strings
}

/** For each style of a cell, by its number, what kind of number it shows. */
function formatsOf(xml: string): Shown[] {
  const own = new Map<number, Shown>()
  const styles: Shown[] = []
  let isCellStyle = false
  for (const token of tokensOf(xml)) {
    if (token.kind === 'text') continue
    if (token.name === 'cellXfs') isCellStyle = token.kind === 'open'
    if (token.kind !== 'open') continue
    const id = Number(token.attributes.numFmtId)
    if (token.name === 'numFmt') own.set(id, shownBy(token.attributes.formatCode ?? ''))
    if (token.name === 'xf' && isCellStyle) styles.push(own.get(id) ?? KNOWN_FORMATS[id] ?? null)
  }
  return styles
}

function shownBy(code: string): Shown {
  const plain = code.replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]/gi, '').toLowerCase()
  if (plain.includes('%')) return 'percent'
  if (/[yd]/.test(plain)) return 'date'
  return /[hs]/.test(plain) ? 'time' : null
}

/** The column of `AB12`, counted from 0. */
function columnOf(cell: string): number | null {
  const letters = /^[A-Z]+/.exec(cell)?.[0]
  return letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : null
}

function letterOf(column: number): string {
  const last = String.fromCharCode(65 + (column % 26))
  return column < 26 ? last : letterOf(Math.floor(column / 26) - 1) + last
}
