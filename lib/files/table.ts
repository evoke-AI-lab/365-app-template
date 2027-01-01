import type { Allowance } from './allowance'

/** A row by its number in the sheet. A cell with nothing in it is not there, and each text is on one line. */
export type Row = { number: string; cells: string[] }

/** What somebody wrote beside a cell. Its row and its column are counted from 0. */
export type Remark = { row: number; column: number; text: string }

/** A column of the first line takes as much at the most: a tab and the three letters of `XFD`. */
const LETTERS = 4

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

/** The remarks of a sheet, each on a line with the name of its cell, such as `B2`. Empty when there is none. */
export function remarksText(remarks: Remark[]): string {
  const lines = remarks.map(({ row, column, text }) => `${letterOf(column)}${row + 1}: ${oneLine(text).trim()}`)
  return lines.length > 0 ? ['Comments on cells:', ...lines].join('\n') : ''
}

function takeCells(rows: Row[], allowed: Allowance): void {
  for (const { cells } of rows) cells.forEach((cell) => allowed.take(cell.length))
}

function letterOf(column: number): string {
  const last = String.fromCharCode(65 + (column % 26))
  return column < 26 ? last : letterOf(Math.floor(column / 26) - 1) + last
}
