import { Allowance } from './allowance'
import type { Bytes } from './bytes'
import { changesOf, isHidden, looksOf, type Looks } from './old-word-changes'
import { inFont, symbolOf } from './symbol-font'
import { FileProblem } from './types'

/** What the end of a paragraph means for its text: the end of a cell or of a row of a table, or the level of a heading. `style` is the number of its style. */
export type Paragraph = { end: 'cell' | 'row' | null; isInTable: boolean; heading: number; style: number }
/** The bytes of the text from `from` up to `to`, and what is said of them. */
type Run<T> = { from: number; to: number; what: T }

const PAGE = 512
const PLAIN: Paragraph = { end: null, isInTable: false, heading: 0, style: 0 }
const PLAIN_LOOKS: Looks = {}

/** The changes to a paragraph that matter here, by their numbers in the file. */
const IN_TABLE = 0x2416, ROW_END = 0x2417, INNER_CELL = 0x244b, INNER_ROW_END = 0x244c, ELSEWHERE = [0x6645, 0x6646]
const OF_PARAGRAPHS = [IN_TABLE, ROW_END, INNER_CELL, INNER_ROW_END]

/**
 * What a Word 97–2003 file says about its text beside it, by the place of the text in the file: what each paragraph is, and which
 * characters nobody sees. `where` are the two lists of pages, `hiding` the numbers of the styles that hide their text, and `fonts`
 * those that have pictures in the places of letters.
 */
export function marksOf(word: Bytes, where: { characters: Bytes; paragraphs: Bytes }, data: Bytes | undefined, hiding: Set<number>, fonts: Map<number, string>) {
  const characters = finder(runsOf(word, where.characters, 1, (page, at) => {
    const looks = at === 0 ? PLAIN_LOOKS : looksOf(page.within(at + 1, page.u8(at)))
    if (looks.font !== undefined && !fonts.has(looks.font)) delete looks.font
    return Object.keys(looks).length > 0 ? looks : null
  }), PLAIN_LOOKS)
  const elsewhere = changesElsewhere(data)
  const paragraph = finder(runsOf(word, where.paragraphs, 13, (page, at) => (at === 0 ? null : paragraphOf(page, at, elsewhere))), PLAIN)
  return {
    paragraph,
    /** Deleted, but still there for whoever goes through the changes. `ofPiece` is the look of the whole piece, which comes later. */
    isDeleted: (at: number, ofPiece: Looks) => ofPiece.isDeleted ?? characters(at).isDeleted ?? false,
    /** What a character shows. One that somebody inserted as a symbol stands in the text as a bracket. */
    shown(at: number, c: string): string {
      const { symbol, font = -1 } = characters(at)
      return symbol ? symbolOf(fonts.get(symbol.font) ?? '', symbol.number) : c < ' ' ? c : inFont(fonts.get(font) ?? '', c)
    },
    isHidden(at: number, ofPiece: Looks) {
      const { hidden, style = -1 } = characters(at)
      return isHidden(ofPiece.hidden ?? hidden, hiding.size > 0 && hiding.has(style) !== hiding.has(paragraph(at).style))
    },
  }
}

function paragraphOf(page: Bytes, at: number, elsewhere: (place: number) => Iterable<number>): Paragraph {
  const words = page.u8(at)
  const [from, length] = words ? [at + 1, words * 2 - 1] : [at + 2, page.u8(at + 1) * 2]
  if (length < 2) return PLAIN
  const style = page.u16(from)
  const changes = page.within(from + 2, length - 2)
  const on = onIn(changes)
  for (const { number, value } of changesOf(changes)) if (ELSEWHERE.includes(number)) for (const more of elsewhere(value.u32(0))) on.add(more)
  return {
    end: on.has(ROW_END) || on.has(INNER_ROW_END) ? 'row' : on.has(INNER_CELL) ? 'cell' : null,
    isInTable: on.has(IN_TABLE),
    heading: style >= 1 && style <= 9 ? style : 0,
    style,
  }
}

/** The changes that matter for a paragraph, without those that a later one takes back. */
function onIn(changes: Bytes): Set<number> {
  const on = new Set<number>()
  for (const { number, value } of changesOf(changes)) {
    if (!OF_PARAGRAPHS.includes(number)) continue
    if (value.u8(0) !== 0) on.add(number)
    else on.delete(number)
  }
  return on
}

/**
 * A row of many cells has too much to say for its page, and says it in the stream `Data`. Many paragraphs may name the same place,
 * so it is read once. No two places have the same bytes, or a broken file could have all of them read for each paragraph.
 */
function changesElsewhere(data: Bytes | undefined): (place: number) => Iterable<number> {
  const known = new Map<number, Set<number>>()
  const allowed = new Allowance(data?.length ?? 0)
  return (place) => {
    if (!data) return []
    let on = known.get(place)
    if (!on) {
      const length = data.u16(place)
      allowed.take(length)
      known.set(place, (on = onIn(data.within(place + 2, length))))
    }
    return on
  }
}

/**
 * The runs in the pages that `list` names, without those of which `read` says nothing. Each page has the places of its runs, and for
 * each run where its own part begins.
 */
function runsOf<T>(word: Bytes, list: Bytes, step: number, read: (page: Bytes, at: number) => T | null): Run<T>[] {
  const runs: Run<T>[] = []
  const pages = Math.floor((list.length - 4) / 8)
  const seen = new Set<number>()
  for (let n = 0; n < pages; n++) {
    const number = list.u32((pages + 1 + n) * 4) & 0x3fffff
    if (seen.has(number)) throw new FileProblem('damaged') // each page is about other bytes of the text
    seen.add(number)
    const page = word.within(number * PAGE, PAGE)
    const count = page.u8(PAGE - 1)
    for (let run = 0; run < count; run++) {
      const from = page.u32(run * 4), to = page.u32(run * 4 + 4)
      if (to < from) throw new FileProblem('damaged')
      const what = read(page, page.u8((count + 1) * 4 + run * step) * 2)
      if (what !== null) runs.push({ from, to, what })
    }
  }
  return runs
}

/** Finds what is said about the byte at a place, in runs that come in their order. */
function finder<T>(runs: Run<T>[], otherwise: T): (at: number) => T {
  runs.sort((a, b) => a.from - b.from)
  let last: Run<T> | undefined // the next character is mostly of the same run
  return (at) => {
    if (last && last.from <= at && at < last.to) return last.what
    let low = 0, high = runs.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (runs[middle].to <= at) low = middle + 1
      else high = middle
    }
    const run = runs[low]
    if (!run || run.from > at) return otherwise
    last = run
    return run.what
  }
}
