/** What a document says, in its order. `picture` is the path of a picture inside the file. */
export type Content = { text: string } | { picture: string }

/** A part of a document that has a name of its own: a slide, a sheet, or the whole of a Word file, which has none. */
export type Section = { name: string; contents: Content[] }

/** What a reader gives of a document. */
export type Reading = {
  sections: Section[]
  /** A picture by its path. Without it, pictures in this kind of file are not read, and the AI is told so. */
  bytes?: (path: string) => Uint8Array<ArrayBuffer> | undefined
  /** The same as a PDF, which is read in the place of the sections. */
  pdf?: Uint8Array<ArrayBuffer>
}

/** The text of these, without the pictures among them. */
export const textOf = (contents: Content[]): string => contents.flatMap((c) => ('text' in c ? [c.text] : [])).join('\n')

/** Sections that are only text, each with one or more of them, without what says nothing. */
export const textSections = (parts: [name: string, ...texts: string[]][]): Section[] =>
  parts.map(([name, ...texts]) => ({ name, contents: texts.filter((text) => text.trim()).map((text) => ({ text: text.trimEnd().replace(/^\n+/, '') })) }))
    .filter(({ contents }) => contents.length > 0)
