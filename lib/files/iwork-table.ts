import { cellAllowance } from './allowance'
import type { Bytes } from './bytes'
import type { IwaObject, Message } from './iwa'
import { oneLine, percent, shownNumber, type Row } from './table'
import { FileProblem } from './types'

export type Table = { name: string; columns: number; rows: Row[] }

/** The types of the objects that a table is made of. */
const MODEL = 6001, TILE = 6002, LIST = 6005, LIST_PART = 6011
/** What a cell has, by a number in it. A star, a slider or a menu is a number or a text too. */
const NUMBER = 2, TEXT = 3, DATE = 5, TRUTH = 6, DURATION = 7, ERROR = 8, RICH_TEXT = 9, MONEY = 10
/** Two kinds of number formats: a percentage, and a menu of before 2019, where the number says which of its choices it is. */
const PERCENTAGE = 258, MENU = 266
const DAY_0 = Date.UTC(2001, 0, 1), DAY_S = 86_400
/** The offset of a cell that is not there. */
const NOWHERE = 0xffff
const ROWS_IN_TILE = 256

/** What a format says of the numbers that it shows: its kind, the letters of a date, and the menu of which the number is a choice. */
type Format = { kind: number; letters: string; menu: number }
type Cell = { kind: number; number: number; text?: number; richText?: number; format?: number }

/** The tables of a file. `textOf` gives a text that has more than one look, by the number of its object. */
export class IworkTables {
  private readonly owned = new Set<number>()
  private readonly cells = cellAllowance()
  // What the cells of a table name by a number. It is read once, and each cell that names a text has the same one.
  private readonly strings = this.lists((entry) => oneLine(entry.text(3)))
  private readonly richTexts = this.lists((entry) => oneLine(this.textOf(this.named(entry, 9)?.references(1)[0] ?? -1)))
  private readonly formats = this.lists((entry) => formatOf(entry.message(6)))
  private readonly menus = this.lists((entry) => this.named(entry, 4)?.messages(2).map(choiceOf) ?? [])

  constructor(private readonly objects: Map<number, IwaObject>, private readonly textOf: (id: number) => string) {}

  /** The table that `info` places on a page, a slide or a sheet. */
  of(info: Message): Table | undefined {
    const model = this.get(info.references(2)[0], MODEL)
    const store = model?.message(4), tiles = store?.message(3)
    if (!model || !store || !tiles) return undefined
    const written = this.writer(store)
    const columns = model.number(7) ?? 0
    const rows = new Map<number, Row>()
    for (const place of tiles.messages(1)) {
      const before = (place.number(1) ?? 0) * (tiles.number(2) ?? ROWS_IN_TILE)
      for (const row of this.own(place.references(2)[0], TILE)?.messages(5) ?? []) {
        const number = before + (row.number(1) ?? 0) + 1
        const cells: string[] = []
        for (const [column, cell] of cellsOf(row)) {
          if (column >= columns) throw new FileProblem('damaged')
          this.cells.take(1)
          const text = written(cell)
          if (text) cells[column] = text
        }
        rows.set(number, { number: String(number), cells })
      }
    }
    return { name: model.text(8), columns, rows: [...rows].sort(([a], [b]) => a - b).map(([, row]) => row) }
  }

  private get(id: number | undefined, type: number): Message | undefined {
    const object = this.objects.get(id ?? -1)
    return object?.type === type ? object.message : undefined
  }

  /** A part of one table or of one list. In a broken file a thousand can have the same. */
  private own(id: number | undefined, type: number): Message | undefined {
    const part = this.get(id, type)
    if (!part || id === undefined) return undefined
    if (this.owned.has(id)) throw new FileProblem('damaged')
    this.owned.add(id)
    return part
  }

  /** Gives a list by the number of its object. `read` takes what matters from an entry. */
  private lists<T>(read: (entry: Message) => T): (id?: number) => Map<number, T> {
    const known = new Map<number, Map<number, T>>()
    return (id = -1) => {
      const list = known.get(id) ?? new Map(this.entriesOf(id).map((entry) => [entry.number(1) ?? 0, read(entry)]))
      known.set(id, list)
      return list
    }
  }

  private entriesOf(id: number): Message[] {
    const first = this.get(id, LIST)
    const parts = first ? [first, ...first.references(4).flatMap((part) => this.own(part, LIST_PART) ?? [])] : []
    return parts.flatMap((part) => part.messages(3))
  }

  private named(entry: Message, field: number): Message | undefined {
    return this.objects.get(entry.references(field)[0] ?? -1)?.message
  }

  private writer(store: Message): (cell: Cell) => string {
    const strings = this.strings(store.references(4)[0]), richTexts = this.richTexts(store.references(17)[0]), menus = this.menus(store.references(16)[0])
    const formats = this.formats(store.references(22)[0] ?? store.references(11)[0])
    return ({ kind, number, text = -1, richText = -1, format = -1 }) => {
      if (kind === TEXT) return strings.get(text) ?? ''
      if (kind === RICH_TEXT) return richTexts.get(richText) ?? ''
      const shown = formats.get(format)
      if (shown?.kind === MENU) return menus.get(shown.menu)?.[number] ?? ''
      if (kind === DATE) return date(number, shown?.letters ?? '')
      return value(kind, number, shown?.kind === PERCENTAGE)
    }
  }
}

const formatOf = (format?: Message): Format => ({ kind: format?.number(1) ?? 0, letters: format?.text(14) ?? '', menu: format?.number(39) ?? -1 })

/** The cells of a row by their columns. A file of before 2019 has them only in the old way, a later one has both. */
function* cellsOf(row: Message): Generator<[column: number, cell: Cell]> {
  const isNew = (row.bytes(6)?.length ?? 0) > 0
  const cells = row.bytes(isNew ? 6 : 3), places = row.bytes(isNew ? 7 : 4)
  if (!cells || !places) return
  const unit = isNew && row.number(8) ? 4 : 1
  for (let column = 0; column * 2 + 2 <= places.length; column++) {
    const at = places.u16(column * 2)
    if (at !== NOWHERE) yield [column, (isNew ? newCell : oldCell)(cells, at * unit)]
  }
}

/** Reads the values of a cell in their order: each is there only when its mark is set. */
function valuesOf(cells: Bytes, marks: number, at: number) {
  return (mark: number, width: number): number | undefined => {
    if (!(marks & mark)) return undefined
    at += width
    return at - width
  }
}

function newCell(cells: Bytes, at: number): Cell {
  const next = valuesOf(cells, cells.u32(at + 8), at + 12)
  const decimal = next(0x1, 16), double = next(0x2, 8), seconds = next(0x4, 8), text = next(0x8, 4), richText = next(0x10, 4)
  for (let mark = 0x20; mark <= 0x1000; mark *= 2) next(mark, 4) // its looks, its formula and its remark
  const kind = cells.u8(at + 1)
  const ofNumber = next(0x2000, 4), ofMoney = next(0x4000, 4), ofDate = next(0x8000, 4)
  const format = kind === DATE ? ofDate : kind === MONEY ? ofMoney : ofNumber
  const place = double ?? seconds
  return {
    kind,
    number: decimal !== undefined ? decimalAt(cells, decimal) : place !== undefined ? cells.f64(place) : NaN,
    text: text && cells.u32(text), richText: richText && cells.u32(richText), format: format && cells.u32(format),
  }
}

function oldCell(cells: Bytes, at: number): Cell {
  const next = valuesOf(cells, cells.u32(at + 4), at + 12)
  for (const mark of [0x2, 0x4, 0x8, 0x80, 0x100, 0x400, 0x800]) next(mark, 4) // its looks, its formula and its remark
  const richText = next(0x200, 4), text = next(0x10, 4)
  const place = next(0x20, 8) ?? next(0x40, 8)
  const hasFormat = place !== undefined && cells.u32(at + 8) !== 0 // its number stands after the value
  return {
    kind: cells.u8(at + 1),
    number: place === undefined ? NaN : cells.f64(place),
    text: text && cells.u32(text), richText: richText && cells.u32(richText), format: hasFormat ? cells.u32(place + 8) : undefined,
  }
}

/** A number of 34 decimal digits, in the 16 bytes of IEEE 754. */
function decimalAt(cells: Bytes, at: number): number {
  const high = cells.u16(at + 14)
  let digits = BigInt(high & 1)
  for (let n = 13; n >= 0; n--) digits = digits * BigInt(256) + BigInt(cells.u8(at + n))
  const number = Number(`${digits}e${((high & 0x7fff) >> 1) - 6176}`)
  return high & 0x8000 ? -number : number
}

function value(kind: number, number: number, isPercentage: boolean): string {
  if (kind === ERROR) return '#ERROR!'
  if (!Number.isFinite(number)) return ''
  if (kind === TRUTH) return number > 0 ? 'TRUE' : 'FALSE'
  if (kind === DURATION) return duration(number)
  if (kind !== NUMBER && kind !== MONEY) return ''
  return isPercentage ? percent(number) : shownNumber(number, null, DAY_0)
}

/**
 * A date by its format, such as `MMMM d, y`. Where that shows no day and no year, the file has some that nobody chose: a group of a
 * pivot table is "January" of every year, and a time has the day on which it was typed.
 */
function date(seconds: number, format: string): string {
  const day = new Date(DAY_0 + Math.round(seconds) * 1000)
  if (Number.isNaN(day.getTime())) return ''
  const letters = format.replace(/'[^']*'/g, '')
  const has = (some: RegExp) => some.test(letters)
  const name = (what: 'weekday' | 'month') => day.toLocaleString('en', { [what]: 'long', timeZone: 'UTC' })
  const parts: (string | false)[] = has(/[yYuUrdDgwW]/) ? [] : [
    has(/[Eec]/) && name('weekday'), has(/[ML]/) && name('month'), has(/[Qq]/) && `Q${Math.floor(day.getUTCMonth() / 3) + 1}`, has(/[hHkK]/) && day.toISOString().slice(11, 19),
  ]
  return parts.filter(Boolean).join(' ') || shownNumber(seconds / DAY_S, 'date', DAY_0)
}

/** `01:30:00`, and the parts of a second when there are any. */
function duration(seconds: number): string {
  const thousandths = Math.round(Math.abs(seconds) * 1000)
  const parts = [thousandths / 3_600_000, (thousandths / 60_000) % 60, (thousandths / 1000) % 60].map((part) => String(Math.floor(part)).padStart(2, '0'))
  const rest = thousandths % 1000
  return `${seconds < 0 ? '-' : ''}${parts.join(':')}${rest ? `.${String(rest).padStart(3, '0').replace(/0+$/, '')}` : ''}`
}

/** A choice of a menu is a text or a number. */
function choiceOf(choice: Message): string {
  const number = choice.message(4)?.bytes(1)
  return oneLine(choice.message(5)?.text(1) ?? '') || (number?.length === 8 ? String(number.f64(0)) : '')
}
