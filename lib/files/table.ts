import type { Allowance } from './allowance'

/** What a number in a cell stands for, which its format says and not the number. */
export type Shown = 'date' | 'time' | 'percent' | null
/** A row by its number in the sheet. A cell with nothing in it is not there, and each text is on one line. */
export type Row = { number: string; cells: string[] }

/** The number formats that Excel does not write down in a file, because each program knows them. */
export const KNOWN_FORMATS: Record<number, Shown> = {
  9: 'percent', 10: 'percent', 14: 'date', 15: 'date', 16: 'date', 17: 'date', 18: 'time', 19: 'time', 20: 'time', 21: 'time', 22: 'date', 45: 'time', 46: 'time', 47: 'time',
}
/** A column of the first line takes as much at the most: a tab and the three letters of `XFD`. */
const LETTERS = 4
const DAY_MS = 86_400_000
/** Excel takes no number format that is longer. */
const LONGEST_FORMAT = 255
/** Day 0 of Excel's calendar, and the one of files that began on an old Mac. Its 29 February 1900 is why this is not the 31st. */
export const DAY_0 = Date.UTC(1899, 11, 30), DAY_0_MAC = Date.UTC(1904, 0, 1)

/** A text as it stands in a cell, because a line is a row. */
export const oneLine = (text: string) => text.replace(/\s+/g, ' ')

/**
 * A table as the AI gets it: the letters of the columns, then a line for each row that has something, with its number. All tables of
 * a file take from the same `allowed`: a small file can say one long text in a million cells.
 */
export function tableText(rows: Row[], allowed: Allowance): string {
  const filled = rows.filter(({ cells }) => cells.length > 0)
  const columns = filled.reduce((most, { cells }) => Math.max(most, cells.length), 0)
  if (columns === 0) return ''
  allowed.take(columns * LETTERS)
  for (const { number, cells } of filled) allowed.take(number.length + cells.length) // the tabs first, because they are soon counted
  takeCells(filled, allowed)
  const line = (first: string, cells: string[]) => [first, ...Array.from(cells, (c) => c ?? '')].join('\t').trimEnd()
  const letters = line('', Array.from({ length: columns }, (_, n) => letterOf(n)))
  return [letters, ...filled.map(({ number, cells }) => line(number, cells))].join('\n')
}

/** A table that stands in a text, as office-text.ts gives one: a line for each row, and a tab after each cell. */
export function lineTable({ rows, columns }: { rows: Row[]; columns: number }, allowed: Allowance): string {
  allowed.take(rows.length * columns)
  takeCells(rows, allowed)
  return rows.map(({ cells }) => Array.from({ length: columns }, (_, n) => `${cells[n] ?? ''}\t`).join('')).join('\n')
}

function takeCells(rows: Row[], allowed: Allowance): void {
  for (const { cells } of rows) cells.forEach((cell) => allowed.take(cell.length))
}

/** A number as Excel shows it, as nearly as it matters: a date is a number in the file, and so is a percentage. */
export function shownNumber(number: number, shown: Shown, day0: number): string {
  if (shown === 'percent') return percent(number)
  const at = new Date(Math.round((day0 + number * DAY_MS) / 1000) * 1000)
  if (shown && !Number.isNaN(at.getTime())) {
    const [date, time] = at.toISOString().slice(0, 19).split('T')
    if (shown === 'time' && number < 1) return time
    return number % 1 === 0 ? date : `${date} ${time}`
  }
  return String(Number(number.toPrecision(15))) // 0.1 + 0.2 is 0.30000000000000004 in the file, and 0.3 in Excel
}

export const percent = (number: number) => `${Number((number * 100).toPrecision(12))}%`

/** What a number format of the file's own shows. */
export function shownBy(code: string): Shown {
  if (code.length > LONGEST_FORMAT) return null
  // What is in quotes is only text, and what is in brackets a colour or a country, unless it counts hours: `[h]:mm`.
  const plain = code.replace(/"[^"]*"|\\.|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '').toLowerCase()
  if (plain.includes('%')) return 'percent'
  if (/[yd]/.test(plain)) return 'date'
  if (/[hs]/.test(plain)) return 'time'
  return plain.includes('m') ? 'date' : null // only the month; beside an hour it is the minute
}

function letterOf(column: number): string {
  const last = String.fromCharCode(65 + (column % 26))
  return column < 26 ? last : letterOf(Math.floor(column / 26) - 1) + last
}
