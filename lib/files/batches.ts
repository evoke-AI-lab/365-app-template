import type { ContentPart } from '@/lib/ai'
import type { Piece } from './types'

/**
 * What one request may have. Next.js keeps at most 10 MB of a body, in the portal and again in the app, and cuts the rest off
 * without a word: this leaves room for the question. The portal refuses a call that could cost more than 272,000 tokens.
 */
const MOST_BYTES = 9_500_000, MOST_TOKENS = 250_000
/** What the portal reckons for a picture, whatever it does cost, and for a text a token for each byte. */
const PICTURE_TOKENS = { high: 3_000, original: 36_000 }
/** A long text goes in pieces of this size, so that one fills up what the last request has left. */
const TEXT_BYTES = 60_000

const bytesOf = (text: string) => new TextEncoder().encode(JSON.stringify(text)).length

/** The pieces, as many together as fit into one request, in their order. It takes a piece only when somebody asks for the next batch. */
export async function* inBatches(pieces: AsyncIterable<Piece>): AsyncGenerator<ContentPart[]> {
  let batch: ContentPart[] = []
  let bytes = 0
  let tokens = 0
  for await (const piece of pieces) {
    for (const part of cut(piece)) {
      const text = bytesOf(part.label) + bytesOf(part.text ?? '')
      const size = text + (part.picture?.url.length ?? 0)
      const cost = text + (part.picture ? PICTURE_TOKENS[part.picture.detail] : 0)
      if (batch.length > 0 && (bytes + size > MOST_BYTES || tokens + cost > MOST_TOKENS)) {
        yield batch
        batch = []
        bytes = tokens = 0
      }
      batch.push({ type: 'text', text: part.text === undefined ? part.label : `${part.label}:\n${part.text}` })
      if (part.picture) batch.push({ type: 'image_url', image_url: part.picture })
      bytes += size
      tokens += cost
    }
  }
  if (batch.length > 0) yield batch
}

/** A piece whose text is long, as several that say which part each is. */
function cut(piece: Piece): Piece[] {
  if (piece.text === undefined || bytesOf(piece.text) <= TEXT_BYTES) return [piece]
  const texts = cutText(piece.text)
  return texts.map((text, n) => ({ label: `${piece.label} (part ${n + 1} of ${texts.length})`, text, picture: n === 0 ? piece.picture : undefined }))
}

/** At the ends of lines where there are any, and never within a character. */
function cutText(text: string): string[] {
  const found: string[] = []
  for (let from = 0; from < text.length; from += found.at(-1)!.length) {
    let some = text.slice(from, from + TEXT_BYTES)
    while (bytesOf(some) > TEXT_BYTES) some = some.slice(0, Math.floor(some.length * 0.8))
    if (from + some.length < text.length) {
      const line = some.lastIndexOf('\n') + 1
      if (line > some.length / 2) some = some.slice(0, line)
      else if (/[\ud800-\udbff]$/.test(some)) some = some.slice(0, -1)
    }
    found.push(some)
  }
  return found
}
