import type { Bytes } from './bytes'
import { FileProblem } from './types'

/** What the end of a paragraph means for its text: the end of a cell or of a row of a table, or the level of a heading. */
export type Paragraph = { end: 'cell' | 'row' | null; isInTable: boolean; heading: number }
/** The bytes of the text from `from` up to `to`, and what is said of them. */
type Run<T> = { from: number; to: number; what: T }

const PAGE = 512
const PLAIN: Paragraph = { end: null, isInTable: false, heading: 0 }

/** The changes to a paragraph or to characters that matter here, by their numbers in the file. */
const DELETED = 0x0800, SYMBOL = 0x6a09
const IN_TABLE = 0x2416, ROW_END = 0x2417, INNER_CELL = 0x244b, INNER_ROW_END = 0x244c, ELSEWHERE = [0x6645, 0x6646]
const TABLE_SHAPE = 0xd608, TABS = 0xc615
/** How long the value of a change is, by the highest three bits of its number. 6 says it itself. */
const VALUE_LENGTH = [1, 1, 2, 4, 2, 2, 0, 3]

/**
 * What a Word 97–2003 file says about its text beside it, by the place of the text in the file: which characters nobody sees
 * (deleted, but still there for whoever goes through the changes), and what each paragraph is. `where` are the two lists of pages.
 */
export function marksOf(word: Bytes, where: { characters: Bytes; paragraphs: Bytes }, data: Bytes | undefined) {
  const hidden = [...runsOf(word, where.characters, 1, (page, at) => {
    const changes = at === 0 ? [] : [...changesOf(page.within(at + 1, page.u8(at)))]
    // A symbol stands in the text as a bracket, and its own character is of a font that says nothing without it.
    return changes.some(({ number, value }) => (number === DELETED && value.u8(0) !== 0) || number === SYMBOL)
  })].filter(({ what }) => what)
  const paragraphs = [...runsOf(word, where.paragraphs, 13, (page, at) => (at === 0 ? PLAIN : paragraphOf(page, at, data)))]
  return {
    isHidden: finder(hidden, false),
    paragraph: finder(paragraphs, PLAIN),
  }
}

function paragraphOf(page: Bytes, at: number, data: Bytes | undefined): Paragraph {
  const words = page.u8(at)
  const [from, length] = words ? [at + 1, words * 2 - 1] : [at + 2, page.u8(at + 1) * 2]
  if (length < 2) return PLAIN
  const style = page.u16(from)
  const paragraph: Paragraph = { ...PLAIN, heading: style >= 1 && style <= 9 ? style : 0 }
  let changes = [...changesOf(page.within(from + 2, length - 2))]
  // A row of many cells has too much to say for its page.
  const elsewhere = changes.find(({ number }) => ELSEWHERE.includes(number))
  if (elsewhere && data) {
    const place = elsewhere.value.u32(0)
    changes = [...changes, ...changesOf(data.within(place + 2, data.u16(place)))]
  }
  for (const { number, value } of changes) {
    const isOn = value.length > 0 && value.u8(0) !== 0
    if (number === IN_TABLE) paragraph.isInTable = isOn
    else if (!isOn) continue
    else if (number === ROW_END || number === INNER_ROW_END) paragraph.end = 'row'
    else if (number === INNER_CELL) paragraph.end ??= 'cell'
  }
  return paragraph
}

/** The runs in the pages that `list` names. Each page has the places of its runs, and for each run where its own part begins. */
function* runsOf<T>(word: Bytes, list: Bytes, step: number, read: (page: Bytes, at: number) => T): Generator<Run<T>> {
  const pages = Math.floor((list.length - 4) / 8)
  for (let n = 0; n < pages; n++) {
    const page = word.within((list.u32((pages + 1 + n) * 4) & 0x3fffff) * PAGE, PAGE)
    const count = page.u8(PAGE - 1)
    for (let run = 0; run < count; run++) {
      const from = page.u32(run * 4), to = page.u32(run * 4 + 4)
      if (to < from) throw new FileProblem('damaged')
      yield { from, to, what: read(page, page.u8((count + 1) * 4 + run * step) * 2) }
    }
  }
}

function* changesOf(bytes: Bytes): Generator<{ number: number; value: Bytes }> {
  for (let at = 0; at + 2 < bytes.length; ) {
    const number = bytes.u16(at)
    at += 2
    let length = VALUE_LENGTH[number >> 13]
    if (number === TABLE_SHAPE) length = bytes.u16(at) + 1
    else if (number >> 13 === 6) length = bytes.u8(at) + 1
    // The longest change of the tabulator does not fit its own length, and nothing that matters comes after it.
    if (number === TABS && length === 256) return
    yield { number, value: bytes.within(at, length) }
    at += length
  }
}

/** Finds what is said about the byte at a place, in runs that come in their order. */
function finder<T>(runs: Run<T>[], otherwise: T): (at: number) => T {
  runs.sort((a, b) => a.from - b.from)
  return (at) => {
    let low = 0, high = runs.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (runs[middle].to <= at) low = middle + 1
      else high = middle
    }
    const run = runs[low]
    return run && run.from <= at ? run.what : otherwise
  }
}
