import { textAllowance, type Allowance } from './allowance'
import type { OfficeKind } from './kind'
import { openOffice, type OfficePackage } from './office-package'
import { contentsOf } from './office-text'
import type { Content, Reading, Section } from './section'
import { WORKBOOK, sheetsOf } from './sheet'
import { FileProblem } from './types'
import { tokensOf } from './xml'

const DOCUMENT = 'word/document.xml', PRESENTATION = 'ppt/presentation.xml'

/** What a Word, PowerPoint or Excel file says, in its order, and `bytes` for its pictures. Throws `FileProblem`. */
export function readOffice(kind: OfficeKind, bytes: Uint8Array): Reading {
  const file = openOffice(bytes)
  const [main, read] = ({ word: [DOCUMENT, wordSections], slides: [PRESENTATION, slideSections], sheet: [WORKBOOK, sheetSections] } as const)[kind]
  if (!file.has(main)) throw new FileProblem('damaged')
  return { sections: read(file, textAllowance()).filter(({ contents }) => contents.length > 0), bytes: file.bytes }
}

function wordSections(file: OfficePackage, allowed: Allowance): Section[] {
  const beside = (kind: string) => [...file.named(DOCUMENT).values()].filter((path) => path.startsWith(`word/${kind}`)).flatMap((path) => contentsOf(file, path, allowed))
  return [
    { name: '', contents: contentsOf(file, DOCUMENT, allowed) },
    { name: 'headers and footers', contents: once([...beside('header'), ...beside('footer')]) },
    { name: 'footnotes', contents: [...beside('footnotes'), ...beside('endnotes')] },
    { name: 'comments', contents: beside('comments.') },
  ]
}

/** The first page, the even and the odd ones have headers of their own, which mostly say the same. */
const once = (contents: Content[]) => [...new Map(contents.map((c) => [JSON.stringify(c), c])).values()]

function slideSections(file: OfficePackage, allowed: Allowance): Section[] {
  const named = file.named(PRESENTATION)
  const slides = [...tokensOf(file.xml(PRESENTATION))].flatMap((t) => (t.kind === 'open' && t.name === 'sldId' ? (named.get(t.attributes['r:id'] ?? '') ?? []) : []))
  return slides.map((path, n) => {
    const notes = [...file.named(path).values()].filter((p) => p.includes('/notesSlides/')).flatMap((p) => contentsOf(file, p, allowed))
    // The page of the notes ends with the number of the slide.
    const said = notes.flatMap((c) => ('text' in c ? [c.text.replace(new RegExp(`(^|\\n)${n + 1}$`), '')] : [])).filter(Boolean).map((text) => ({ text: `Speaker's notes: ${text}` }))
    return { name: `slide ${n + 1} of ${slides.length}`, contents: [...contentsOf(file, path, allowed), ...said] }
  })
}

const sheetSections = (file: OfficePackage, allowed: Allowance): Section[] =>
  sheetsOf(file, allowed).map(({ name, text, drawings }) => ({
    name: `sheet "${name}"`,
    contents: [...(text ? [{ text }] : []), ...drawings.flatMap((drawing) => contentsOf(file, drawing, allowed))],
  }))
