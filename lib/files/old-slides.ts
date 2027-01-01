import { Allowance, textAllowance } from './allowance'
import type { Bytes } from './bytes'
import { textSections, type Section } from './section'
import { FileProblem } from './types'

/** The kinds of records that matter here, by their numbers in the file. */
const DOCUMENT = 0x03e8, LIST = 0x0ff0, IN_LIST = 0x03f3, SLIDE = 0x03ee, SLIDE_HEAD = 0x03ef, NOTES = 0x03f0
const TEXT = 0x0fa0, NARROW_TEXT = 0x0fa8, TEXT_IN_LIST = 0x0f9e
const EDIT = 0x0ff5, PLACES = 0x1772
/** Which of the lists in the document is that of the slides, and which that of their notes. */
const SLIDES = 0, NOTES_PAGES = 2
/** What the small stream beside the slides says of a file that has a password. */
const LOCKED = 0xf3d1c4df
const ANY = -1
/** What stands before each record: its marks, its kind and its length. */
const HEAD = 8

type Part = { kind: number; number: number; isFolder: boolean; at: number; length: number }
/** One slide, or one page of notes, as a list of the document has it: where it is, and the texts that are kept there. */
type Listed = { place: number; id: number; texts: string[] }

/** The slides of a PowerPoint 97–2003 file in the order of the show, with the speaker's notes. Throws `FileProblem`. */
export function oldSlideSections(file: Bytes, user: Bytes | undefined): Section[] {
  if (!user) throw new FileProblem('damaged')
  if (user.u32(12) === LOCKED) throw new FileProblem('password')
  // Each part has a place of its own, so all of them together are not longer than the file. In a broken one they could be.
  const read = new Allowance(file.length)
  const claimed = (at: number | undefined, kind: number) => {
    const part = partAt(file, at, kind)
    read.take(HEAD + part.length)
    return part
  }

  const { places, document } = placesOf(file, user.u32(16), claimed)
  const parts = [...partsIn(file, claimed(places.get(document), DOCUMENT))]
  const listed = (which: number) => parts.filter(({ kind, number }) => kind === LIST && number === which).flatMap((part) => listedIn(file, part))
  const slides = listed(SLIDES)
  const notes = new Map(listed(NOTES_PAGES).map((page) => [page.id, page]))
  const allowed = textAllowance()
  const textsOf = (page: Listed, kind: number) => pageText(file, claimed(places.get(page.place), kind), page.texts, allowed)
  return textSections(slides.map((slide, n) => {
    const { text, notes: id } = textsOf(slide, SLIDE)
    const page = notes.get(id)
    const said = page ? textsOf(page, NOTES).text : ''
    return [`slide ${n + 1} of ${slides.length}`, text, said && `Speaker's notes: ${said}`]
  }))
}

/**
 * Where each part of the presentation begins, by its number. Every time that somebody saved, PowerPoint wrote what had changed to
 * the end of the file, with the places of that alone. So the last edit is read first, and an older one says only what is missing.
 */
function placesOf(file: Bytes, last: number, claimed: (at: number, kind: number) => Part): { places: Map<number, number>; document: number } {
  const places = new Map<number, number>()
  let document = 0
  for (let edit = last; edit !== 0; ) {
    const { at, length } = claimed(edit, EDIT)
    if (length >= 32 && file.u32(at + 28) !== 0) throw new FileProblem('password')
    document ||= file.u32(at + 16)
    const list = claimed(file.u32(at + 12), PLACES)
    for (let entry = list.at; entry < list.at + list.length; ) {
      const first = file.u32(entry) & 0xfffff, count = file.u32(entry) >>> 20
      for (let n = 0; n < count; n++) if (!places.has(first + n)) places.set(first + n, file.u32(entry + 4 + n * 4))
      entry += 4 + count * 4
    }
    edit = file.u32(at + 8)
  }
  return { places, document }
}

function partAt(file: Bytes, at: number | undefined, kind: number): Part {
  if (at === undefined) throw new FileProblem('damaged')
  const mark = file.u16(at)
  const part = { kind: file.u16(at + 2), number: mark >> 4, isFolder: (mark & 0xf) === 0xf, at: at + HEAD, length: file.u32(at + 4) }
  file.part(part.at, part.length)
  if (part.kind !== kind && kind !== ANY) throw new FileProblem('damaged')
  return part
}

/** What lies directly in a part, or with `isDeep` also what lies in those, each before what is in it. */
function* partsIn(file: Bytes, folder: Part, isDeep = false): Generator<Part> {
  const end = folder.at + folder.length
  for (let at = folder.at; at + HEAD <= end; ) {
    const part = partAt(file, at, ANY)
    if (part.at + part.length > end) throw new FileProblem('damaged')
    yield part
    at = isDeep && part.isFolder ? part.at : part.at + part.length
  }
}

function listedIn(file: Bytes, list: Part): Listed[] {
  const listed: Listed[] = []
  for (const part of partsIn(file, list)) {
    if (part.kind === IN_LIST) listed.push({ place: file.u32(part.at), id: file.u32(part.at + 12), texts: [] })
    else if (part.kind === TEXT || part.kind === NARROW_TEXT) listed.at(-1)?.texts.push(textOf(file, part))
  }
  return listed
}

/** The texts of one page in the order of its shapes, and the number of its notes. A title may be kept in the list of all slides. */
function pageText(file: Bytes, page: Part, kept: string[], allowed: Allowance): { text: string; notes: number } {
  const lines: string[] = []
  // A text that is kept in the list is there once, and a page can name it as often as it likes.
  const add = (text: string) => {
    allowed.take(text.length + 1)
    lines.push(text)
  }
  const used = new Set<number>()
  let notes = 0
  for (const part of partsIn(file, page, true)) {
    if (part.kind === TEXT || part.kind === NARROW_TEXT) add(textOf(file, part))
    else if (part.kind === SLIDE_HEAD && page.kind === SLIDE) notes = file.u32(part.at + 16)
    else if (part.kind === TEXT_IN_LIST) {
      const n = file.u32(part.at)
      used.add(n)
      add(kept[n] ?? '')
    }
  }
  const said = new Set(lines)
  const unused = kept.filter((line, n) => !used.has(n) && !said.has(line))
  // The number of the slide and the day stand as a star, and PowerPoint puts them in when it shows the page.
  return { text: [...unused, ...lines].filter((line) => line.trim() && line !== '*').join('\n'), notes }
}

function textOf(file: Bytes, { kind, at, length }: Part): string {
  const text = kind === TEXT ? file.utf16(at, length >> 1) : NARROW.decode(file.part(at, length))
  return text.replace(/[\r\v]/g, '\n')
}

const NARROW = new TextDecoder('windows-1252')
