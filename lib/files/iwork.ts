import { textAllowance, type Allowance } from './allowance'
import { objectsOf, type IwaObject, type Message } from './iwa'
import { IworkText } from './iwork-text'
import { once } from './lines'
import { textSections, type Reading, type Section } from './section'
import { lineTable, tableText } from './table'
import { FileProblem } from './types'
import { unzipped } from './zip'

/** The first object of a file, and its type when the file is of Pages. */
const DOCUMENT = 1, PAGES = 10_000
/** Kinds of texts. A box says none. */
const HEADER = 1, FOOTNOTE = 2

/**
 * What a Pages, Keynote or Numbers file says. Apple has never described how it is made. Where no text is found, or in a file of
 * before 2013, there is only the picture or the PDF that the program put beside it for others to look at. Throws `FileProblem`.
 */
export function readIwork(file: Uint8Array): Reading {
  const parts = unzipped(file, (path) => /\.(iwa|iwph|iwpv2)$|(^|\/)Index\.zip$/.test(path))
  if (Object.keys(parts).some((path) => /\.iwp/.test(path))) throw new FileProblem('password')
  const index = Object.keys(parts).find((path) => path.endsWith('Index.zip'))
  const objects = objectsOf(Object.values(index ? unzipped(parts[index], (path) => path.endsWith('.iwa')) : parts))
  const document = objects.get(DOCUMENT)
  const sectionsOf = document?.type === PAGES ? pagesSections : document?.message.references(1).length ? sheetSections : slideSections
  const sections = sectionsOf(objects, textAllowance())
  return sections.length > 0 ? { sections } : previewOf(file)
}

type Objects = Map<number, IwaObject>

function pagesSections(objects: Objects, allowed: Allowance): Section[] {
  const texts = new IworkText(objects, allowed, lineTable)
  return textSections([
    ['', texts.of(objects.get(DOCUMENT)?.message.references(4)[0])],
    ['text boxes', texts.lying()],
    ['headers and footers', once(texts.ofKind(HEADER))],
    ['footnotes', texts.ofKind(FOOTNOTE)],
    ['comments', texts.comments()],
  ])
}

function sheetSections(objects: Objects, allowed: Allowance): Section[] {
  const texts = new IworkText(objects, allowed, ({ name, rows }) => {
    const text = tableText(rows, allowed)
    return text && `Table "${name}":\n${text}`
  })
  const sheets = objects.get(DOCUMENT)?.message.references(1) ?? []
  const parts = sheets.map((id): [string, ...string[]] => {
    const sheet = objects.get(id)?.message
    return [`sheet "${sheet?.text(1) ?? ''}"`, ...(sheet?.references(2) ?? []).map((lying) => texts.of(lying))]
  })
  return textSections([...parts, ['comments', texts.comments()]])
}

function slideSections(objects: Objects, allowed: Allowance): Section[] {
  const texts = new IworkText(objects, allowed, lineTable)
  const slides = slidesOf(objects)
  const parts = slides.map((slide, n): [string, ...string[]] => {
    const words = [...slide.references(5), ...slide.references(7)].map((lying) => texts.of(lying)).filter(Boolean) // its title first
    const notes = texts.of(objects.get(slide.references(27)[0] ?? -1)?.message.references(1)[0])
    return [`slide ${n + 1} of ${slides.length}`, words.join('\n'), notes && `Speaker's notes: ${notes}`]
  })
  return textSections([...parts, ['comments', texts.comments()]])
}

/** The slides in their order. In the list at its side Keynote has them under each other, as deep as somebody likes. */
function slidesOf(objects: Objects): Message[] {
  const get = (id = -1) => objects.get(id)?.message
  const left = get(get(DOCUMENT)?.references(2)[0])?.message(3)?.references(2).reverse() ?? []
  const nodes = new Set<number>()
  while (left.length > 0) {
    const id = left.pop()!
    if (nodes.has(id)) continue
    nodes.add(id)
    left.push(...(get(id)?.references(1).reverse() ?? []))
  }
  return [...nodes].flatMap((id) => get(get(id)?.references(2)[0]) ?? [])
}

function previewOf(file: Uint8Array): Reading {
  const found = Object.entries(unzipped(file, (path) => /(^|\/)(preview\.jpg|QuickLook\/Preview\.pdf)$/i.test(path)))
  const pdf = found.find(([path]) => path.endsWith('.pdf')), picture = found.find(([path]) => path.endsWith('.jpg'))
  if (pdf) return { sections: [], pdf: pdf[1] }
  if (picture) return { sections: [{ name: 'its first page (others cannot be read)', contents: [{ picture: picture[0] }] }], bytes: () => picture[1] }
  throw new FileProblem('unsupported')
}
