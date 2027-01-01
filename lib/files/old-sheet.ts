import { textAllowance } from './allowance'
import { Bytes } from './bytes'
import { decoderOf } from './code-page'
import { DAY_0, DAY_0_MAC, KNOWN_FORMATS, shownBy, shownNumber, type Shown } from './number-format'
import { textSections, type Section, type Unread } from './section'
import { oneLine, remarksText, tableText, type Remark, type Row } from './table'
import { FileProblem } from './types'

/** The kinds of records that matter here, by their numbers in the file. */
const BEGIN = 0x0809, BEGIN_BEFORE = [0x0009, 0x0209, 0x0409], END = 0x000a, CONTINUE = 0x003c
const PASSWORD = 0x002f, CODE_PAGE = 0x0042, DATES = 0x0022, SHEET = 0x0085, STRINGS = 0x00fc, FORMAT = 0x041e, STYLE = 0x00e0
const SHARED_TEXT = 0x00fd, TEXT = 0x0204, RICH_TEXT = 0x00d6, NUMBER = 0x0203, SHORT_NUMBER = 0x027e, SHORT_NUMBERS = 0x00bd
const FORMULA = 0x0006, FORMULA_TEXT = 0x0207, TRUTH_OR_ERROR = 0x0205
const OBJECT = 0x005d, OBJECT_TEXT = 0x01b6, NOTE = 0x001c

/** Excel 97 to 2003, which has Unicode, and Excel 5 and 95, which have a code page. */
const EXCEL_97 = 0x0600, EXCEL_5 = 0x0500
/** The kind of a sheet with cells for a reader. The others are a chart and two kinds of programs, of which one has cells too. */
const OF_CELLS = 0
/** The kind of object that a remark beside a cell is. */
const REMARK = 25
/** In Excel 5 a long remark goes on in another record, which says this in the place of the row. */
const GOES_ON = 0xffff
const ERRORS: Record<number, string> = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A' }

/** One record of the file. `more` is what did not fit into it, and follows in records of its own. */
type Part = { kind: number; data: Bytes; more: Bytes[] }
type Book = { isUnicode: boolean; decoder: TextDecoder; day0: number; strings: string[]; formats: Shown[]; sheets: { name: string; kind: number; at: number }[] }

/**
 * The sheets of an Excel 5–2003 file in their order, each as a table, as sheet.ts gives those of a new one. What is left out goes into
 * `unread`. Throws `FileProblem`.
 */
export function oldSheetSections(file: Bytes, unread: Set<Unread>): Section[] {
  const book = bookOf(file)
  const allowed = textAllowance()
  // Each sheet ends before the next one begins, so that a broken file cannot have the same cells in all of them.
  const inPlace = [...book.sheets].sort((a, b) => a.at - b.at)
  const ends = new Map(inPlace.map((sheet, n) => [sheet, inPlace[n + 1]?.at ?? file.length]))
  return textSections(book.sheets.filter(({ kind }) => kind === OF_CELLS)
    .map((sheet) => {
      const { rows, boxes, remarks } = contentsOf(file, sheet.at, ends.get(sheet)!, book, unread)
      return [`sheet "${sheet.name}"`, tableText(rows, allowed), boxes.join('\n'), remarksText(remarks)]
    }))
}

function* recordsOf(file: Bytes, from: number, to: number): Generator<Part> {
  let last: Part | undefined
  for (let at = from; at + 4 <= to; ) {
    const kind = file.u16(at), data = file.within(at + 4, file.u16(at + 2))
    if (kind === CONTINUE && last) last.more.push(data)
    else {
      if (last) yield last
      last = { kind, data, more: [] }
      if (kind === END) { // nothing goes on after it, and what comes next may be no record at all
        yield last
        last = undefined
      }
    }
    at += 4 + data.length
  }
  if (last) yield last
}

/** What the first part of the file says for all sheets. */
function bookOf(file: Bytes): Book {
  const version = file.u16(4)
  if (BEGIN_BEFORE.includes(file.u16(0)) || (file.u16(0) === BEGIN && version < EXCEL_5)) throw new FileProblem('oldOffice')
  if (file.u16(0) !== BEGIN || (version !== EXCEL_97 && version !== EXCEL_5)) throw new FileProblem('damaged')
  const book: Book = { isUnicode: version === EXCEL_97, decoder: decoderOf(1252), day0: DAY_0, strings: [], formats: [], sheets: [] }
  const own = new Map<number, Shown>()
  const styles: number[] = []
  for (const { kind, data, more } of recordsOf(file, 0, file.length)) {
    if (kind === END) break
    if (kind === PASSWORD) throw new FileProblem('password')
    if (kind === CODE_PAGE) book.decoder = decoderOf(data.u16(0))
    else if (kind === DATES) book.day0 = data.u16(0) === 1 ? DAY_0_MAC : DAY_0
    else if (kind === SHEET) book.sheets.push({ at: data.u32(0), kind: data.u8(5), name: textIn(book, data, 6, 1) })
    else if (kind === FORMAT) own.set(data.u16(0), shownBy(textIn(book, data, 2, book.isUnicode ? 2 : 1)))
    else if (kind === STYLE) styles.push(data.u16(2))
    else if (kind === STRINGS) book.strings = sharedStrings([data, ...more])
  }
  book.formats = styles.map((id) => own.get(id) ?? KNOWN_FORMATS.get(id) ?? null)
  return book
}

/** The cells of a sheet, what the boxes and shapes say that lie on it, and the remarks beside its cells. */
function contentsOf(file: Bytes, from: number, to: number, book: Book, unread: Set<Unread>): { rows: Row[]; boxes: string[]; remarks: Remark[] } {
  const rows = new Map<number, Row>()
  let depth = 0 // a chart that lies on a sheet has a beginning and an end of its own, and numbers that are no cells
  let formula: Bytes | null = null
  const boxes: string[] = [], remarks: Remark[] = []
  let object = { kind: 0, number: 0 }
  const ofRemarks = new Map<number, string>() // their texts, by the numbers of their objects: the cells come later
  const put = (cell: Bytes, text: string, column = cell.u16(2)) => {
    if (!text) return
    const number = cell.u16(0)
    if (!rows.has(number)) rows.set(number, { number: String(number + 1), cells: [] })
    rows.get(number)!.cells[column] = text
  }
  const shown = (number: number, style: number) => {
    const format = book.formats[style] ?? null
    if (format === 'unit') unread.add('units')
    return shownNumber(number, format, book.day0)
  }

  for (const { kind, data, more } of recordsOf(file, from, to)) {
    if (kind === BEGIN) depth++
    else if (kind === END && --depth <= 0) break
    if (depth !== 1) continue
    if (kind === SHARED_TEXT) put(data, book.strings[data.u32(6)] ?? '')
    else if (kind === TEXT || kind === RICH_TEXT) put(data, oneLine(textIn(book, data, 6, 2, more)))
    else if (kind === NUMBER) put(data, shown(data.f64(6), data.u16(4)))
    else if (kind === SHORT_NUMBER) put(data, shown(shortNumber(data.i32(6)), data.u16(4)))
    else if (kind === SHORT_NUMBERS) {
      for (let n = 0; 4 + n * 6 + 6 <= data.length - 2; n++) put(data, shown(shortNumber(data.i32(6 + n * 6)), data.u16(4 + n * 6)), data.u16(2) + n)
    } else if (kind === TRUTH_OR_ERROR) put(data, truthOrError(data.u8(7) !== 0, data.u8(6)))
    else if (kind === FORMULA) {
      formula = data
      // What came out: a number, or a mark that says which of the others. A text follows in a record of its own.
      if (data.u16(12) !== 0xffff) put(data, shown(data.f64(6), data.u16(4)))
      else if (data.u8(6) === 1 || data.u8(6) === 2) put(data, truthOrError(data.u8(6) === 2, data.u8(8)))
    } else if (kind === FORMULA_TEXT && formula) put(formula, oneLine(textIn(book, data, 0, 2, more)))
    else if (kind === OBJECT && book.isUnicode) object = { kind: data.u16(4), number: data.u16(6) }
    else if (kind === OBJECT_TEXT && data.u16(10) > 0) {
      const parts = new Parts(more, 0) // the record itself only says how long the text is
      const text = parts.text(data.u16(10), parts.u8())
      if (object.kind === REMARK) ofRemarks.set(object.number, text)
      else boxes.push(text)
    } else if (kind === NOTE) {
      const [row, column] = [data.u16(0), data.u16(2)]
      if (!book.isUnicode) {
        const text = book.decoder.decode(data.part(6, Math.min(data.u16(4), data.length - 6)))
        if (row !== GOES_ON) remarks.push({ row, column, text })
        else if (remarks.length > 0) remarks.at(-1)!.text += text
      } else if (ofRemarks.has(data.u16(6))) {
        remarks.push({ row, column, text: ofRemarks.get(data.u16(6))! })
        ofRemarks.delete(data.u16(6)) // each has one cell, and a broken file could have a million for one
      }
    }
  }
  return { rows: [...rows].sort(([a], [b]) => a - b).map(([, row]) => row), boxes, remarks }
}

const truthOrError = (isError: boolean, value: number) => (isError ? (ERRORS[value] ?? '#N/A') : value ? 'TRUE' : 'FALSE')

/** Most numbers are written in 4 bytes: a whole number or the upper half of a longer one, and a hundred times as much if it says so. */
function shortNumber(bits: number): number {
  half.setInt32(4, bits & ~3, true)
  const number = bits & 2 ? bits >> 2 : half.getFloat64(0, true)
  return bits & 1 ? number / 100 : number
}

const half = new DataView(new ArrayBuffer(8))

/** The text at a place, after its length in `width` bytes. */
function textIn({ isUnicode, decoder }: Book, data: Bytes, at: number, width: 1 | 2, more: Bytes[] = []): string {
  const length = width === 1 ? data.u8(at) : data.u16(at)
  const from = at + width
  if (!isUnicode) return decoder.decode(data.part(from, length))
  const parts = new Parts([data, ...more], from)
  return parts.text(length, parts.u8())
}

/** All texts of the file, each once: the cells name them by their numbers. */
function sharedStrings(all: Bytes[]): string[] {
  const count = all[0].u32(4)
  const parts = new Parts(all, 8)
  const strings: string[] = []
  while (strings.length < count) {
    const length = parts.u16(), marks = parts.u8()
    // After the text come its fonts, and how to say a Japanese one.
    const fonts = marks & 8 ? parts.u16() * 4 : 0
    const sounds = marks & 4 ? parts.u16() + parts.u16() * 0x10000 : 0
    strings.push(oneLine(parts.text(length, marks)))
    parts.skip(fonts + sounds)
  }
  return strings
}

const NARROW = new TextDecoder('windows-1252')

/** Reads on from one record to those that continue it. */
class Parts {
  private n = 0
  /** A character of two halves, such as 😀, can be cut between two records. This one waits for the second half. */
  private readonly wide = new TextDecoder('utf-16le', { ignoreBOM: true })

  constructor(private readonly parts: Bytes[], private at: number) {}

  private get part(): Bytes {
    for (; this.n < this.parts.length; this.n++) {
      if (this.at < this.parts[this.n].length) return this.parts[this.n]
      this.at -= this.parts[this.n].length
    }
    throw new FileProblem('damaged')
  }

  u8 = () => this.part.u8(this.at++)
  u16 = () => this.u8() + this.u8() * 0x100
  skip = (length: number) => void (this.at += length)

  /** `length` characters, of one or of two bytes as `marks` say. When a text goes on in the next record, that one says it anew. */
  text(length: number, marks: number): string {
    let text = ''
    let isWide = (marks & 1) !== 0
    for (let left = length; left > 0; ) {
      if (this.at >= (this.parts[this.n]?.length ?? 0)) isWide = (this.u8() & 1) !== 0
      const part = this.part
      const count = Math.min(left, Math.floor((part.length - this.at) / (isWide ? 2 : 1)))
      if (count === 0) throw new FileProblem('damaged')
      left -= count
      const bytes = part.part(this.at, count * (isWide ? 2 : 1))
      text += isWide ? this.wide.decode(bytes, { stream: left > 0 }) : NARROW.decode(bytes)
      this.at += bytes.length
    }
    return text
  }
}
