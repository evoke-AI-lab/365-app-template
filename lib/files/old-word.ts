import type { Bytes } from './bytes'
import { marksOf, type Paragraph } from './old-word-marks'
import { textSections, type Section } from './section'
import { FileProblem } from './types'

/** Where the head of the file says things: its version, its marks, how many characters each part has, and where the lists are. */
const VERSION = 0x02, FLAGS = 0x0a, COUNTS = 0x4c, LISTS = 0x9a
const HAS_PASSWORD = 0x0100, OTHER_TABLE = 0x0200
/** Word 97. Before it, everything stood elsewhere. */
const FIRST_VERSION = 0xc0
/** The numbers of the lists: of the pages about characters and about paragraphs, and of the pieces of the text. */
const CHARACTERS = 12, PARAGRAPHS = 13, PIECES = 33

/** The parts of the text in the order in which they follow each other. The macros are of Word 6. */
const PARTS = ['text', 'footnotes', 'headers', 'macros', 'comments', 'endnotes', 'boxes', 'boxesInHeaders'] as const

/** What stands in the text in the place of something else. The first ones are Word's own. */
const CELL_END = '\x07', LINE = '\v', PAGE_END = '\f', COLUMN_END = '\x0e', PARAGRAPH_END = '\r'
const FIELD = '\x13', FIELD_RESULT = '\x14', FIELD_END = '\x15', HYPHEN = '\x1e'
/** These two no text can have. A heading ends with the second one and those that follow it, by its level. */
const ROW_END = '\ufdd0', HEADING_END = 0xfdd0

/** What a Word 97–2003 file says. `stream` gives the others beside `word`, its main one. Throws `FileProblem`. */
export function oldWordSections(word: Bytes, stream: (name: string) => Bytes | undefined): Section[] {
  if (word.u16(0) !== 0xa5ec) throw new FileProblem('damaged')
  const flags = word.u16(FLAGS)
  if (flags & HAS_PASSWORD) throw new FileProblem('password')
  if (word.u16(VERSION) < FIRST_VERSION) throw new FileProblem('unsupported')
  const table = stream(flags & OTHER_TABLE ? '1Table' : '0Table')
  if (!table) throw new FileProblem('damaged')

  const list = (n: number) => table.within(word.u32(LISTS + n * 8), word.u32(LISTS + n * 8 + 4))
  const all = textOf(word, list(PIECES), marksOf(word, { characters: list(CHARACTERS), paragraphs: list(PARAGRAPHS) }, stream('Data')))
  let from = 0
  const parts = Object.fromEntries(PARTS.map((name, n) => [name, readable(all.slice(from, (from += word.u32(COUNTS + n * 4))))])) as Record<(typeof PARTS)[number], string>
  return textSections([
    ['', parts.text],
    ['text boxes', parts.boxes],
    ['headers and footers', once(`${parts.headers}\n${parts.boxesInHeaders}`)],
    ['footnotes', `${parts.footnotes}\n${parts.endnotes}`],
    ['comments', parts.comments],
  ])
}

/** The first page, the even and the odd ones have headers of their own, which mostly say the same. */
const once = (text: string) => [...new Set(text.split('\n').filter(Boolean))].join('\n')

/**
 * All characters of the file, each at its own place, because the parts are counted in characters: one that nobody sees is there as
 * a zero. The text lies in pieces, in the order in which it was written and not in the one in which it is read.
 */
function textOf(word: Bytes, list: Bytes, marks: ReturnType<typeof marksOf>): string {
  // Before the pieces come changes for whole pieces, of a file that was saved in a hurry.
  let at = 0
  while (list.u8(at) === 1) at += 3 + list.u16(at + 1)
  if (list.u8(at) !== 2) throw new FileProblem('damaged')
  const pieces = list.within(at + 5, list.u32(at + 1))
  const count = Math.floor((pieces.length - 4) / 12)

  let text = ''
  for (let n = 0; n < count; n++) {
    const length = pieces.u32(n * 4 + 4) - pieces.u32(n * 4)
    if (length < 0 || text.length + length > word.length) throw new FileProblem('damaged')
    const place = pieces.u32((count + 1) * 4 + n * 8 + 2)
    const isNarrow = (place & 0x40000000) !== 0
    const start = isNarrow ? (place & 0x3fffffff) / 2 : place
    const width = isNarrow ? 1 : 2
    const plain = isNarrow ? WINDOWS_1252.decode(word.part(start, length)) : word.utf16(start, length)
    text += plain.replace(/[^]/g, (c, i: number) => marked(c, start + i * width, marks))
  }
  return text
}

const WINDOWS_1252 = new TextDecoder('windows-1252')

function marked(c: string, at: number, marks: ReturnType<typeof marksOf>): string {
  // A mark of a field stays, also when it was deleted: without one of the three the others say something else.
  if (c === FIELD || c === FIELD_RESULT || c === FIELD_END) return c
  if (marks.isHidden(at)) return '\0'
  return c === PARAGRAPH_END || c === CELL_END ? ending(c, marks.paragraph(at)) : c
}

function ending(c: string, { end, isInTable, heading }: Paragraph): string {
  if (end === 'row') return ROW_END
  if (end === 'cell' || c === CELL_END) return CELL_END
  if (isInTable) return ' '
  return heading ? String.fromCharCode(HEADING_END + heading) : c
}

/** The text of one part as the other readers give it: a paragraph is a line, the cells of a table are apart by a tab. */
function readable(part: string): string {
  let text = ''
  let line = ''
  const fields: boolean[] = [] // for each field that is open, whether its code is being read, and not its result
  let codes = 0
  const end = (last: string) => {
    text += line + last
    line = ''
  }
  for (const c of part) {
    if (c === FIELD) {
      fields.push(true)
      codes++
    } else if (c === FIELD_RESULT || c === FIELD_END) {
      if (fields.pop()) codes--
      if (c === FIELD_RESULT) fields.push(false)
    } else if (codes > 0) continue
    else if (c === CELL_END) line = `${line.replace(/ $/, '')}\t`
    else if (c === PARAGRAPH_END || c === LINE || c === PAGE_END || c === COLUMN_END || c === ROW_END) end('\n')
    else if (c > ROW_END && c.charCodeAt(0) <= HEADING_END + 9) {
      line = line.trim() && `${'#'.repeat(Math.min(6, c.charCodeAt(0) - HEADING_END))} ${line}`
      end('\n')
    } else if (c === HYPHEN) line += '-'
    else if (c >= ' ' || c === '\t') line += c
  }
  return (text + line).trim() // a footnote begins with the tab after its number
}
