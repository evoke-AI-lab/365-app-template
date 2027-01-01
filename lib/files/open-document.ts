import { strFromU8 } from 'fflate'
import { textAllowance, type Allowance } from './allowance'
import { once } from './lines'
import { OpenBody } from './open-body'
import { OpenHidden } from './open-hidden'
import { openSheetSections } from './open-sheet'
import { textOf, type Reading, type Section, type Unread } from './section'
import { FileProblem } from './types'
import { tokensOf, type XmlToken } from './xml'
import { unzipped } from './zip'

/** What hides a text. Only a document of text is searched for what it hides, so of a sheet and a slide the AI is told that there is some. */
const HIDES = /text:display=["']none["']|text:is-hidden=["']true["']/

/** What an OpenDocument text, presentation or spreadsheet says, in its order, and `bytes` for its pictures. Throws `FileProblem`. */
export function readOpenDocument(file: Uint8Array): Reading {
  const parts = unzipped(file, (path) => /(^|\/)(content|styles|manifest)\.xml$/.test(path))
  const xml = (path: string) => (parts[path] ? strFromU8(parts[path]) : '')
  if (xml('META-INF/manifest.xml').includes('encryption-data')) throw new FileProblem('password')
  const content = xml('content.xml'), styles = xml('styles.xml')
  if (!content) throw new FileProblem('damaged')

  const allowed = textAllowance()
  const read = new Set<string>()
  const wordsOf = (path: string) => {
    if (read.has(path)) return ''
    read.add(path) // a file can name the same one a million times
    return objectWords(xml(`${path}/content.xml`), allowed)
  }
  const kind = /<office:(text|presentation|spreadsheet)[\s>]/.exec(content)?.[1]
  if (!kind) throw new FileProblem('unsupported')
  const unread = new Set<Unread>()
  if (kind !== 'text' && (HIDES.test(content) || HIDES.test(styles))) unread.add('hidden')
  const sections = {
    text: () => textSections(content, styles, allowed, wordsOf),
    presentation: () => slideSections(tokensOf(content), allowed, wordsOf),
    spreadsheet: () => openSheetSections(tokensOf(content), tokensOf(styles), allowed, unread, wordsOf),
  }[kind as 'text' | 'presentation' | 'spreadsheet']()
  return { sections: sections.filter(({ contents }) => contents.length > 0), unread, bytes: (path) => unzipped(file, (name) => name === path)[path] }
}

function bodyOf(xml: string, allowed: Allowance, wordsOf?: (path: string) => string, hiding?: OpenHidden): OpenBody {
  const body = new OpenBody(allowed, wordsOf, hiding)
  for (const token of tokensOf(xml)) body.take(token)
  return body
}

function textSections(content: string, styles: string, allowed: Allowance, wordsOf: (path: string) => string): Section[] {
  const hiding = new OpenHidden([styles, content])
  // The styles with a name come first. The only paragraphs among them are those of the headers and footers.
  const beside = once(textOf(bodyOf(styles, allowed, undefined, hiding).contents))
  const body = bodyOf(content, allowed, wordsOf, hiding)
  return [
    { name: '', contents: body.contents },
    { name: 'headers and footers', contents: beside ? [{ text: beside }] : [] },
    { name: 'footnotes', contents: body.notes },
    { name: 'comments', contents: body.comments },
  ]
}

function slideSections(tokens: Iterable<XmlToken>, allowed: Allowance, wordsOf: (path: string) => string): Section[] {
  const slides: OpenBody[] = []
  for (const token of tokens) {
    if (token.kind === 'open' && token.name === 'page') slides.push(new OpenBody(allowed, wordsOf))
    slides.at(-1)?.take(token)
  }
  return slides.map((slide, n) => {
    const said = textOf(slide.notes), remarks = textOf(slide.comments)
    const beside = [said && `Speaker's notes: ${said}`, remarks && `Comments: ${remarks}`].filter(Boolean).map((text) => ({ text }))
    return { name: `slide ${n + 1} of ${slides.length}`, contents: [...slide.contents, ...beside] }
  })
}

/** The words and numbers of a chart, or a formula as LibreOffice writes it down for itself. */
function objectWords(xml: string, allowed: Allowance): string {
  let formula = ''
  let isChart = false
  for (const token of tokensOf(xml)) {
    if (token.kind === 'text' && token.inside === 'annotation') formula += token.text
    else if (token.kind === 'open' && token.name === 'chart') isChart = true
  }
  const words = formula.trim() || textOf(bodyOf(xml, allowed).contents)
  return words && `[${formula.trim() ? 'Formula' : isChart ? 'Chart' : 'Object'}: ${words}]`
}
