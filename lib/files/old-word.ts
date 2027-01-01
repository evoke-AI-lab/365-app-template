import { textAllowance, type Allowance } from './allowance'
import type { Bytes } from './bytes'
import { Lines, once } from './lines'
import { looksOf, looksOfPiece, type Looks } from './old-word-changes'
import { marksOf, type Paragraph } from './old-word-marks'
import { pictureFonts } from './old-word-fonts'
import { hidingStyles } from './old-word-styles'
import { textSections, type Section } from './section'
import { symbolOfField } from './symbol-font'
import { FileProblem } from './types'

/** Where the head of the file says things: its version, its marks, how many characters each part has, and where the lists are. */
const VERSION = 0x02, FLAGS = 0x0a, COUNTS = 0x4c, LISTS = 0x9a
const HAS_PASSWORD = 0x0100, OTHER_TABLE = 0x0200
/** How the file begins. Before Word 97 everything stood elsewhere, and a trial version of it began in the new way already. */
const WORD_97 = 0xa5ec, WORD_6 = 0xa5dc, FIRST_VERSION = 0xc0
/** The numbers of the lists: of the styles, of the pages about characters and about paragraphs, of the fonts, and of the pieces of the text. */
const STYLES = 1, CHARACTERS = 12, PARAGRAPHS = 13, FONTS = 15, PIECES = 33

/** The parts of the text in the order in which they follow each other. The macros are of Word 6. */
const PARTS = ['text', 'footnotes', 'headers', 'macros', 'comments', 'endnotes', 'boxes', 'boxesInHeaders'] as const

/** What stands in the text in the place of something else. The first ones are Word's own. */
const CELL_END = '\x07', LINE = '\v', PAGE_END = '\f', COLUMN_END = '\x0e', PARAGRAPH_END = '\r'
const FIELD = '\x13', FIELD_RESULT = '\x14', FIELD_END = '\x15', HYPHEN = '\x1e'
/** These no text can have: the end of a row and of a paragraph in a cell, and after the last one those of headings by their level. */
const ROW_END = '\ufdd0', IN_CELL = '\ufdd1', HEADING_END = 0xfdd1

/** What a Word 97–2003 file says. `stream` gives the others beside `word`, its main one. Throws `FileProblem`. */
export function oldWordSections(word: Bytes, stream: (name: string) => Bytes | undefined): Section[] {
  if (word.u16(0) === WORD_6) throw new FileProblem('oldOffice')
  if (word.u16(0) !== WORD_97) throw new FileProblem('damaged')
  const flags = word.u16(FLAGS)
  if (flags & HAS_PASSWORD) throw new FileProblem('password')
  if (word.u16(VERSION) < FIRST_VERSION) throw new FileProblem('oldOffice')
  const table = stream(flags & OTHER_TABLE ? '1Table' : '0Table')
  if (!table) throw new FileProblem('damaged')

  const list = (n: number) => table.within(word.u32(LISTS + n * 8), word.u32(LISTS + n * 8 + 4))
  const where = { characters: list(CHARACTERS), paragraphs: list(PARAGRAPHS) }
  // A file whose styles or fonts are cut off is damaged, also when its text is whole. Without its styles nobody knows which text is
  // hidden, and it would be given to the AI; without its fonts a symbol would be a wrong letter.
  const all = textOf(word, list(PIECES), marksOf(word, where, stream('Data'), hidingStyles(list(STYLES)), pictureFonts(list(FONTS))))
  const allowed = textAllowance()
  let from = 0
  const parts = Object.fromEntries(PARTS.map((name, n) => [name, readable(all.slice(from, (from += word.u32(COUNTS + n * 4))), allowed)])) as Record<(typeof PARTS)[number], string>
  return textSections([
    ['', parts.text],
    ['text boxes', parts.boxes],
    ['headers and footers', once(`${parts.headers}\n${parts.boxesInHeaders}`)],
    ['footnotes', `${parts.footnotes}\n${parts.endnotes}`],
    ['comments', parts.comments],
  ])
}

/**
 * All characters of the file, each at its own place, because the parts are counted in characters: one that nobody sees is there as
 * a zero. The text lies in pieces, in the order in which it was written and not in the one in which it is read.
 */
function textOf(word: Bytes, list: Bytes, marks: ReturnType<typeof marksOf>): string {
  // A file that was saved in a hurry has changes for whole pieces, and the longer ones come before all pieces. They are read here, once
  // each: a hundred thousand pieces of twelve bytes can name the same 64 KB.
  const changes: Looks[] = []
  let at = 0
  for (; list.u8(at) === 1; at += 3 + list.u16(at + 1)) changes.push(looksOf(list.within(at + 3, list.u16(at + 1))))
  if (list.u8(at) !== 2) throw new FileProblem('damaged')
  const pieces = list.within(at + 5, list.u32(at + 1))
  const count = Math.floor((pieces.length - 4) / 12)

  let text = ''
  for (let n = 0; n < count; n++) {
    const length = pieces.u32(n * 4 + 4) - pieces.u32(n * 4)
    if (length < 0 || text.length + length > word.length) throw new FileProblem('damaged')
    const about = (count + 1) * 4 + n * 8
    const place = pieces.u32(about + 2), looks = looksOfPiece(pieces.u16(about + 6), changes)
    const isNarrow = (place & 0x40000000) !== 0
    const start = isNarrow ? (place & 0x3fffffff) / 2 : place
    const width = isNarrow ? 1 : 2
    const plain = isNarrow ? WINDOWS_1252.decode(word.part(start, length)) : word.utf16(start, length)
    text += plain.replace(/[^]/g, (c, i: number) => marked(c, start + i * width, marks, looks))
  }
  return text
}

const WINDOWS_1252 = new TextDecoder('windows-1252')

function marked(c: string, at: number, marks: ReturnType<typeof marksOf>, ofPiece: Looks): string {
  // A mark of a field stays, also when it was deleted: without one of the three the others say something else.
  if (c === FIELD || c === FIELD_RESULT || c === FIELD_END) return c
  if (marks.isDeleted(at, ofPiece)) return '\0'
  // Also where it is hidden, the end of a paragraph keeps apart what stands before and after it, and so does the end of a cell.
  if (c === PARAGRAPH_END || c === CELL_END) return ending(c, marks.paragraph(at))
  return marks.isHidden(at, ofPiece) ? '\0' : marks.shown(at, c)
}

function ending(c: string, { end, isInTable, heading }: Paragraph): string {
  if (end === 'row') return ROW_END
  if (end === 'cell' || c === CELL_END) return CELL_END
  if (isInTable) return IN_CELL
  return heading ? String.fromCharCode(HEADING_END + heading) : c
}

/** How this Word writes a word with its sound above it, such as pinyin: `EQ \o\ad(\s\up 10(sound),word)`, a formula that has no result. */
const SOUNDED = /^\s*EQ .*\\o\\a\w+\(\\s\\up\s*\d+\(.*?\)[,;](.*)\)\s*$/
/** Longer than any of these, so that no other formula is searched for long. */
const MOST_SOUNDED = 500

/** The text of one part, with what fields say and not how they are made. */
function readable(part: string, allowed: Allowance): string {
  const lines = new Lines(allowed)
  const fields: boolean[] = [] // for each field that is open, whether its code is being read, and not its result
  let codes = 0
  let code = ''
  for (const c of part) {
    const level = c.charCodeAt(0) - HEADING_END
    if (c === FIELD) {
      fields.push(true)
      codes++
      code = ''
    } else if (c === FIELD_RESULT || c === FIELD_END) {
      const isCode = fields.pop()
      if (isCode) codes--
      if (c === FIELD_RESULT) fields.push(false)
      else if (isCode && codes === 0 && code.length < MOST_SOUNDED) lines.add(SOUNDED.exec(code)?.[1] ?? symbolOfField(code))
    } else if (codes > 0) code += c
    else if (c === CELL_END) lines.endCell()
    else if (c === IN_CELL) lines.endInCell()
    else if (c === PARAGRAPH_END || c === LINE || c === PAGE_END || c === COLUMN_END || c === ROW_END) lines.end()
    else if (level >= 1 && level <= 9) lines.end(level)
    else if (c === HYPHEN) lines.add('-')
    else if (c >= ' ' || c === '\t') lines.add(c)
  }
  return lines.whole()
}
