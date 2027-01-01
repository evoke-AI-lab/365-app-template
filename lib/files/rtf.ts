import { textAllowance } from './allowance'
import { decoderOf } from './code-page'
import { Lines, once } from './lines'
import { textSections, type Reading } from './section'
import { FileProblem } from './types'

type PartName = 'text' | 'boxes' | 'headers' | 'footnotes' | 'comments'
/** What holds until the end of a group. `part` is null in one that says nothing to a reader. */
type State = { part: PartName | null; isFonts: boolean; font: number; fallback: number; isDeleted: boolean; isInTable: boolean; heading: number }

/** Groups whose text stands beside the page or in a place of its own. */
const PARTS: Record<string, PartName> = {
  header: 'headers', headerl: 'headers', headerr: 'headers', headerf: 'headers', footer: 'headers', footerl: 'headers', footerr: 'headers', footerf: 'headers',
  footnote: 'footnotes', annotation: 'comments', shptxt: 'boxes',
}
/** Groups whose text is for the program: fonts and styles, how a field is made, a copy for older programs, a picture in digits. */
const NOT_SHOWN = new Set([
  'fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'fldinst', 'sp', 'shprslt', 'nonshppict', 'nonesttables', 'xe', 'tc', 'rxe',
  'ftnsep', 'ftnsepc', 'aftnsep', 'aftnsepc', 'NeXTGraphic',
])
/** An unknown group with a star may be left out. These have one, and something in them that is shown. */
const SHOWN = new Set([...Object.keys(PARTS), 'shpinst', 'nesttableprops'])
const CHARACTERS: Record<string, string> = {
  tab: '\t', emdash: '—', endash: '–', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”', bullet: '•', emspace: ' ', enspace: ' ', qmspace: ' ',
}
/** The code page of a font, by the number of its characters. Any other number leaves it to the one of the whole file. */
const CODE_PAGES: Record<number, number> = {
  0: 1252, 77: 10_000, 128: 932, 129: 949, 134: 936, 136: 950, 161: 1253, 162: 1254, 163: 1258, 177: 1255, 178: 1256, 186: 1257, 204: 1251, 222: 874, 238: 1250,
}
/** No program puts so many groups into each other, but a broken file may, and each of them takes memory. */
const MOST_GROUPS = 10_000

const code = (c: string) => c.charCodeAt(0)
const OPEN = code('{'), CLOSE = code('}'), CONTROL = code('\\'), HEX = code("'"), STAR = code('*'), SPACE = code(' '), MINUS = code('-')
const isLetter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122)
const isDigit = (c: number) => c >= 48 && c <= 57

/** What an RTF file says: its text, and beside it the boxes, headers, footnotes and comments. Throws `FileProblem`. */
export function readRtf(file: Uint8Array): Reading {
  if (String.fromCharCode(...file.subarray(0, 5)) !== '{\\rtf') throw new FileProblem('damaged')
  const allowed = textAllowance()
  const lines = () => new Lines(allowed)
  const parts: Record<PartName, Lines> = { text: lines(), boxes: lines(), headers: lines(), footnotes: lines(), comments: lines() }
  const decode = decoding()
  const groups: State[] = []
  let state: State = { part: 'text', isFonts: false, font: -1, fallback: 1, isDeleted: false, isInTable: false, heading: 0 }
  let bytes: number[] = [] // of a text in a code page, where a character may have two
  let skip = 0 // what stands after a character of Unicode for programs that do not know it
  let isFirst = false // nothing has come yet in this group: only there a star has a meaning
  let isStarred = false

  const add = (text: string) => {
    if (state.part && !state.isDeleted) parts[state.part].add(text)
  }
  const flush = () => {
    if (bytes.length > 0) add(decode.text(bytes, state.font))
    bytes = []
  }
  const byte = (value: number) => {
    if (value < SPACE) return
    if (skip > 0) skip--
    else if (state.part && !state.isDeleted) bytes.push(value)
  }

  function word(name: string, value: number | null): void {
    flush()
    const isOn = value !== 0
    if (isStarred && !SHOWN.has(name)) state.part = null
    isStarred = false
    if (name === 'fonttbl') state.isFonts = true
    if (state.isFonts) decode.font(name, value ?? 0)
    if (NOT_SHOWN.has(name)) state.part = null
    if (!state.part) return
    if (PARTS[name]) state.part = PARTS[name]

    const lines = parts[state.part]
    if (CHARACTERS[name]) add(CHARACTERS[name])
    else if (name === 'u') {
      add(String.fromCharCode((value ?? 0) & 0xffff))
      skip = state.fallback
    } else if (name === 'uc') state.fallback = Math.max(0, value ?? 1)
    else if (name === 'f') state.font = value ?? 0
    else if (name === 'ansicpg' || name === 'mac') decode.page(name === 'mac' ? 10_000 : (value ?? 1252))
    else if (name === 'par') endParagraph()
    else if (name === 'line' || name === 'sect' || name === 'page' || name === 'column') lines.end()
    else if (name === 'cell' || name === 'nestcell') lines.endCell()
    else if (name === 'row' || name === 'nestrow') lines.end()
    else if (name === 'intbl') state.isInTable = isOn
    else if (name === 'outlinelevel') state.heading = (value ?? 0) + 1
    else if (name === 'deleted') state.isDeleted = isOn
    else if (name === 'plain') state.isDeleted = false
    else if (name === 'pard') Object.assign(state, { isInTable: false, heading: 0 })
  }

  function endParagraph(): void {
    if (!state.part) return
    if (state.isInTable) parts[state.part].endInCell()
    else parts[state.part].end(state.heading <= 9 ? state.heading : 0)
  }

  let at = 0
  do {
    const c = file[at++]
    const wasFirst = isFirst
    isFirst = c === OPEN || (isFirst && c < SPACE)
    if (c === OPEN) {
      flush()
      skip = 0
      if (groups.push(state) > MOST_GROUPS) throw new FileProblem('damaged')
      state = { ...state }
    } else if (c === CLOSE) {
      flush()
      skip = 0
      isStarred = false
      const before = groups.pop()!
      if (state.part && state.part !== before.part) parts[state.part].end()
      state = before
    } else if (c !== CONTROL) byte(c)
    else if (isLetter(file[at])) {
      const from = at
      while (isLetter(file[at])) at++
      const name = String.fromCharCode(...file.subarray(from, Math.min(at, from + 32)))
      const digits = at
      if (file[at] === MINUS && isDigit(file[at + 1])) at++ // without a digit it is a hyphen of the text
      while (isDigit(file[at])) at++
      const value = at > digits ? Number(String.fromCharCode(...file.subarray(digits, Math.min(at, digits + 12)))) : null
      if (file[at] === SPACE) at++
      word(name, value)
      if (name === 'bin') at += Math.max(0, value ?? 0) // a picture as it is, in which a bracket means nothing
    } else {
      const symbol = file[at++]
      if (symbol === HEX) {
        byte(parseInt(String.fromCharCode(...file.subarray(at, at + 2)), 16) || 0)
        at += 2
      } else if (symbol === STAR) isStarred = wasFirst
      else if (symbol === OPEN || symbol === CLOSE || symbol === CONTROL) byte(symbol)
      else if (symbol === 10 || symbol === 13) word('par', null)
      else if (symbol === code('~')) byte(SPACE)
      else if (symbol === code('_')) byte(MINUS)
    }
    if (!(at <= file.length)) throw new FileProblem('damaged') // it ends before its last bracket, or `at` is no number at all
  } while (groups.length > 0)

  return {
    sections: textSections([
      ['', parts.text.whole()],
      ['text boxes', parts.boxes.whole()],
      ['headers and footers', once(parts.headers.whole())],
      ['footnotes', parts.footnotes.whole()],
      ['comments', parts.comments.whole()],
    ]),
  }
}

/** Reads what stands in a code page: that of the font, when it has one of its own, or else that of the file. */
function decoding() {
  const fonts = new Map<number, number>()
  const decoders = new Map<number, TextDecoder>()
  let ofFile = 1252
  let named = 0 // the font of which the table is speaking
  const decoder = (codePage: number) => {
    const known = decoders.get(codePage) ?? decoderOf(codePage)
    decoders.set(codePage, known)
    return known
  }
  return {
    page(codePage: number) {
      ofFile = codePage
    },
    font(name: string, value: number) {
      if (name === 'f') named = value
      else if (name === 'fcharset' && CODE_PAGES[value]) fonts.set(named, CODE_PAGES[value])
      else if (name === 'cpg') fonts.set(named, value)
    },
    text: (bytes: number[], font: number) => decoder(fonts.get(font) ?? ofFile).decode(Uint8Array.from(bytes)),
  }
}
