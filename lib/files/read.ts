import { HEAD_BYTES, kindOf, type DocumentKind } from './kind'
import { UNREAD, type Reading, type Unread } from './section'
import { NO_LETTER, withoutPrivate } from './symbol-font'
import { decodeText } from './text'
import { FileProblem, type Chosen, type Piece, type Why } from './types'

/** A picture in a document with a side shorter than this is a bullet or a line, and says nothing. */
const LEAST_SIDE = 24
/** No browser has a string for much more than this. */
const MOST_TEXT_BYTES = 500_000_000

/** Thrown at the end when there was nothing to read in any of the files, so that nobody pays for an answer about nothing. */
export class NothingToRead extends Error {}

type Report = {
  /** The file that is being read, counted from 1. */
  onFile: (number: number) => void
  /** This file cannot be read. The others go on. */
  onProblem: (number: number, why: Why) => void
}

/**
 * Everything in the chosen files, in their order, for the AI. A piece is made only when somebody asks for it, so a folder of any
 * size fits. The AI gets the number of a file in place of its name, which is often a pupil's; `question` is what the visitor
 * asked, and a file that it names keeps its name. What each kind needs is loaded with the first file of the kind.
 */
export async function* readFiles(chosen: Chosen[], question: string, { onFile, onProblem }: Report): AsyncGenerator<Piece> {
  let hasRead = false
  for (const [n, { file }] of chosen.entries()) {
    onFile(n + 1)
    const label = labelOf(n + 1, file.name, question)
    try {
      for await (const piece of readFile(file, label)) {
        hasRead = true
        yield piece
      }
    } catch (e) {
      // A file that was moved or deleted after it was chosen fails here too.
      onProblem(n + 1, e instanceof FileProblem ? e.why : 'damaged')
      yield { label: `${label} could not be read to its end` }
    }
  }
  if (!hasRead) throw new NothingToRead()
}

/** `File 3`, and its name only when the visitor wrote it in the question. */
export function labelOf(number: number, name: string, question: string): string {
  const stem = name.replace(/\.[^.]+$/, '')
  return stem.length > 1 && question.toLowerCase().includes(stem.toLowerCase()) ? `File ${number} (${name})` : `File ${number}`
}

async function* readFile(file: File, label: string): AsyncGenerator<Piece> {
  const kind = kindOf(file.name, file.type, new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer()))
  if (kind === 'text' && file.size > MOST_TEXT_BYTES) throw new FileProblem('tooLong')
  if (kind === 'text') yield { label, text: decodeText(new Uint8Array(await file.arrayBuffer())) }
  else if (kind === 'picture') yield { label, picture: await (await import('./picture')).readPicture(file) }
  else if (kind === 'pdf') yield* (await import('./pdf')).readPdf(file, label)
  else if (kind === 'video') yield* (await import('./video')).readVideo(file, label)
  else yield* readDocument(kind, file, label)
}

async function readingOf(kind: DocumentKind, bytes: Uint8Array): Promise<Reading> {
  if (kind === 'oldOffice') return (await import('./old-office')).readOldOffice(bytes)
  if (kind === 'rtf') return (await import('./rtf')).readRtf(bytes)
  if (kind === 'openDocument') return (await import('./open-document')).readOpenDocument(bytes)
  if (kind === 'iwork') return (await import('./iwork')).readIwork(bytes)
  return (await import('./office')).readOffice(kind, bytes)
}

async function* readDocument(kind: DocumentKind, file: File, label: string): AsyncGenerator<Piece> {
  const { sections, unread, bytes, pdf } = await readingOf(kind, new Uint8Array(await file.arrayBuffer()))
  if (pdf) return yield* (await import('./pdf')).readPdf(new Blob([pdf]), label)
  if (sections.length === 0) throw new FileProblem(bytes ? 'empty' : 'noText')
  const { readPicture } = await import('./picture')
  const seen = new Set<string>()
  const left = new Set<Unread>([...(bytes ? [] : ['pictures' as const]), ...(unread ?? [])])
  for (const { name, contents } of sections) {
    const where = name ? `${label}, ${name}` : label
    for (const content of contents) {
      if ('text' in content) {
        const text = withoutPrivate(content.text)
        if (text.includes(NO_LETTER)) left.add('symbols')
        yield { label: where, text }
      } else if (!seen.has(content.picture)) {
        seen.add(content.picture) // the school's crest on every slide is sent once
        try {
          const picture = await readPicture(new Blob([bytes?.(content.picture) ?? '']), LEAST_SIDE)
          if (picture) yield { label: `${where}, a picture`, picture }
        } catch {
          // Office has kinds of its own that no browser shows (EMF, WMF). The AI is told that something was there.
          yield { label: `${where}: a picture here could not be read` }
        }
      }
    }
  }
  for (const what of left) yield { label: `${label}: ${UNREAD[what]} were not read` }
}
