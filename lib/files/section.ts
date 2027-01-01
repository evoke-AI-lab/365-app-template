/** What a document says, in its order. `picture` is the path of a picture inside the file. */
export type Content = { text: string } | { picture: string }

/** A part of a document that has a name of its own: a slide, a sheet, or the whole of a Word file, which has none. */
export type Section = { name: string; contents: Content[] }

/**
 * What a reader can leave out, in the words in which the AI is told that it was not read. Otherwise it would say that there is none. The
 * last one is the other way round: what should have been left out, and was not.
 */
export const UNREAD = {
  pictures: 'pictures and charts in it, if there are any, were not read',
  comments: 'comments in it, if there are any, were not read',
  units: 'units that its cells show beside a number, such as a currency, were not read',
  symbols: 'symbols that stand in it as \ufffd were not read',
  hidden: 'some of its text may be hidden on the page, and stands here like the rest',
}
export type Unread = keyof typeof UNREAD

/** What a reader gives of a document. */
export type Reading = {
  sections: Section[]
  /** What the AI is told of it, besides that the pictures were left out. */
  unread?: Iterable<Unread>
  /** A picture by its path. Without it, pictures in this kind of file are not read. */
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
