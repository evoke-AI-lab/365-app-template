import type { ContentPart } from '@/lib/ai'
import type { Attached } from './types'

/** What OpenAI reads, as data. A web address is refused: whoever sends one would have it fetched. */
const PICTURE = /^data:image\/(?:png|jpeg|webp|gif);base64,/

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** What a page sent beside its question, checked: texts, and pictures as data. Null for anything else. For the server. */
export function readAttached(value: unknown): Attached | null {
  if (!isObject(value) || (value.step !== 'notes' && value.step !== 'answer')) return null
  const parts = readParts(value.parts)
  return parts && { step: value.step, parts }
}

function readParts(value: unknown): ContentPart[] | null {
  if (!Array.isArray(value)) return null
  const parts: ContentPart[] = []
  for (const part of value) {
    if (!isObject(part)) return null
    const picture = isObject(part.image_url) ? part.image_url : {}
    if (part.type === 'text' && typeof part.text === 'string') parts.push({ type: 'text', text: part.text })
    else if (part.type === 'image_url' && typeof picture.url === 'string' && PICTURE.test(picture.url) && (picture.detail === 'high' || picture.detail === 'original'))
      parts.push({ type: 'image_url', image_url: { url: picture.url, detail: picture.detail } })
    else return null
  }
  return parts
}
