import type { ContentPart } from '@/lib/ai'

/** A picture for the AI, as `data:image/jpeg;base64,…`. `high` is enough for a page of a book; only `original` keeps small print readable. */
export type Picture = { url: string; detail: 'high' | 'original' }

/** One piece of a file as the AI gets it: what it is ("File 2, page 3 of 10"), and a text, a picture or both. */
export type Piece = { label: string; text?: string; picture?: Picture }

/** What a request is for: the notes on one part of the files, or the answer. */
export type Step = 'notes' | 'answer'

/** What goes beside a question about files from lib/use-answer.ts to lib/ai-route.ts, as the field `attached`. */
export type Attached = { step: Step; parts: ContentPart[] }

/** A file that the visitor chose. `path` has its folders, when it came with one. */
export type Chosen = { file: File; path: string }

/** Why a file cannot be read. lib/i18n.ts has the words for the visitor, which have to be true for every file with this reason. */
export type Why =
  /** It has nothing in it, or nothing that a reader of its pages sees: all its text may be hidden. */
  | 'empty'
  /** Nothing was found in a kind of file whose pictures are not read, so it may have some. */
  | 'noText'
  | 'unsupported'
  /** In a format of Word, Excel or PowerPoint from before 1997, or of Pages, Keynote or Numbers from before 2013. */
  | 'oldOffice' | 'oldIwork'
  | 'sound'
  /** The link to a document at Google, and one to anything else there. */
  | 'google' | 'googleLink'
  | 'password' | 'tooLong' | 'damaged' | 'picture' | 'video'

/** Thrown for a file that cannot be read. The others are read all the same. */
export class FileProblem extends Error {
  constructor(readonly why: Why) {
    super(why)
    this.name = 'FileProblem'
  }
}
