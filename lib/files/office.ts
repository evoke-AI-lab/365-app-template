import type { Kind } from './kind'
import { openOffice, type OfficePackage } from './office-package'
import { contentsOf, type Content } from './office-text'
import { drawingsOf, sheetsOf } from './sheet'
import { FileProblem } from './types'
import { tokensOf } from './xml'

/** A part of a document that has a name of its own: a slide, a sheet, or the whole of a Word file, which has none. */
export type Section = { name: string; contents: Content[] }

const DOCUMENT = 'word/document.xml', PRESENTATION = 'ppt/presentation.xml', WORKBOOK = 'xl/workbook.xml'

/** What a Word, PowerPoint or Excel file says, in its order, and `bytes` for its pictures. Throws `FileProblem`. */
export function readOffice(kind: Extract<Kind, 'word' | 'slides' | 'sheet'>, bytes: Uint8Array): { sections: Section[]; bytes: OfficePackage['bytes'] } {
  const file = openOffice(bytes)
  const [main, read] = ({ word: [DOCUMENT, wordSections], slides: [PRESENTATION, slideSections], sheet: [WORKBOOK, sheetSections] } as const)[kind]
  if (!file.xml(main)) throw new FileProblem('damaged')
  return { sections: read(file).filter(({ contents }) => contents.length > 0), bytes: file.bytes }
}

function wordSections(file: OfficePackage): Section[] {
  const beside = (kind: string) => [...file.named(DOCUMENT).values()].filter((path) => path.startsWith(`word/${kind}`)).flatMap((path) => contentsOf(file, path))
  return [
    { name: '', contents: contentsOf(file, DOCUMENT) },
    { name: 'headers and footers', contents: once([...beside('header'), ...beside('footer')]) },
    { name: 'footnotes', contents: [...beside('footnotes'), ...beside('endnotes')] },
    { name: 'comments', contents: beside('comments.') },
  ]
}

/** The first page, the even and the odd ones have headers of their own, which mostly say the same. */
const once = (contents: Content[]) => [...new Map(contents.map((c) => [JSON.stringify(c), c])).values()]

function slideSections(file: OfficePackage): Section[] {
  const named = file.named(PRESENTATION)
  const slides = [...tokensOf(file.xml(PRESENTATION))].flatMap((t) => (t.kind === 'open' && t.name === 'sldId' ? (named.get(t.attributes['r:id'] ?? '') ?? []) : []))
  return slides.map((path, n) => {
    const notes = [...file.named(path).values()].filter((p) => p.includes('/notesSlides/')).flatMap((p) => contentsOf(file, p))
    // The page of the notes ends with the number of the slide.
    const said = notes.flatMap((c) => ('text' in c ? [c.text.replace(new RegExp(`(^|\\n)${n + 1}$`), '')] : [])).filter(Boolean).map((text) => ({ text: `Speaker's notes: ${text}` }))
    return { name: `slide ${n + 1} of ${slides.length}`, contents: [...contentsOf(file, path), ...said] }
  })
}

const sheetSections = (file: OfficePackage): Section[] =>
  sheetsOf(file).map(({ name, path, text }) => ({
    name: `sheet "${name}"`,
    contents: [...(text ? [{ text }] : []), ...drawingsOf(file, path).flatMap((drawing) => contentsOf(file, drawing))],
  }))
