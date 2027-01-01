import type { Allowance } from './allowance'
import { cellFormats } from './cell-format'
import { DAY_0, DAY_0_MAC, shownNumber, type Shown } from './number-format'
import { isOfComments, type OfficePackage } from './office-package'
import type { Unread } from './section'
import { oneLine, tableText, type Row } from './table'
import { tokensOf } from './xml'

/** `drawings` are the parts with its pictures, charts and boxes of text. */
export type Sheet = { name: string; text: string; drawings: string[] }

export const WORKBOOK = 'xl/workbook.xml'

/** The sheets of an Excel file in their order, each as a table. What is left out goes into `unread`. */
export function sheetsOf(file: OfficePackage, allowed: Allowance, unread: Set<Unread>): Sheet[] {
  const named = file.named(WORKBOOK)
  const strings = sharedStrings(file.xml('xl/sharedStrings.xml'))
  const formatOf = formatsIn(file.xml('xl/styles.xml'))
  let day0 = DAY_0
  const sheets: Sheet[] = []
  for (const token of tokensOf(file.xml(WORKBOOK))) {
    if (token.kind !== 'open') continue
    if (token.name === 'workbookPr' && /^(1|true)$/.test(token.attributes.date1904 ?? '')) day0 = DAY_0_MAC
    const path = token.name === 'sheet' ? named.get(token.attributes['r:id'] ?? '') : undefined
    if (!path) continue
    const { text, drawings } = tableOf(file.xml(path), { strings, formatOf, day0, unread }, allowed)
    const beside = file.named(path)
    if ([...beside.values()].some(isOfComments)) unread.add('comments')
    sheets.push({ name: token.attributes.name ?? '', text, drawings: drawings.flatMap((id) => beside.get(id) ?? []) })
  }
  return sheets
}

/** What all sheets of a file share. */
type Book = { strings: string[]; formatOf: (style: number) => Shown; day0: number; unread: Set<Unread> }

/** The cells of a sheet, and the ids of its drawings. */
function tableOf(xml: string, how: Book, allowed: Allowance): { text: string; drawings: string[] } {
  const rows: Row[] = []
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
        cell = { type: attributes.t ?? 'n', shown: how.formatOf(Number(attributes.s ?? 0)) }
        value = ''
      }
    } else if (token.name === 'c') {
      const text = written(value, cell, how)
      if (text) rows.at(-1)!.cells[column] = text
    }
  }
  return { text: tableText(rows, allowed), drawings }
}

function written(value: string, { type, shown }: { type: string; shown: Shown }, { strings, day0, unread }: Book): string {
  if (type === 's') return strings[Number(value)] ?? ''
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE'
  const number = Number(value)
  if (type !== 'n' || value === '' || !Number.isFinite(number)) return oneLine(value)
  if (shown === 'unit') unread.add('units')
  return shownNumber(number, shown, day0)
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
  return strings.map(oneLine)
}

/** Gives for a style of a cell, by its number, what kind of number it shows. */
function formatsIn(xml: string): (style: number) => Shown {
  const own = new Map<number, string>()
  const styles: number[] = []
  let isCellStyle = false
  for (const token of tokensOf(xml)) {
    if (token.kind === 'text') continue
    if (token.name === 'cellXfs') isCellStyle = token.kind === 'open'
    if (token.kind !== 'open') continue
    const id = Number(token.attributes.numFmtId)
    if (token.name === 'numFmt') own.set(id, token.attributes.formatCode ?? '')
    if (token.name === 'xf' && isCellStyle) styles.push(id)
  }
  return cellFormats(own, styles)
}

/** The column of `AB12`, counted from 0. */
function columnOf(cell: string): number | null {
  const letters = /^[A-Z]+/.exec(cell)?.[0]
  return letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : null
}
