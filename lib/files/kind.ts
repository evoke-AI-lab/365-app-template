import { FileProblem } from './types'

export type OfficeKind = 'word' | 'slides' | 'sheet'
/** What is read whole, and is made of sections. */
export type DocumentKind = OfficeKind | 'oldOffice' | 'rtf' | 'openDocument'
export type Kind = 'picture' | 'pdf' | DocumentKind | 'video' | 'text'

/** How much of a file `kindOf` has to see. */
export const HEAD_BYTES = 4096

const OFFICE: [OfficeKind, RegExp][] = [
  ['word', /\.(docx|docm|dotx|dotm)$|wordprocessingml/],
  ['slides', /\.(pptx|pptm|ppsx|ppsm|potx|potm)$|presentationml/],
  ['sheet', /\.(xlsx|xlsm|xltx|xltm)$|spreadsheetml/],
]

/** Such a file says what it is as the first thing in its zip, unless somebody packed it again. */
const OPEN_DOCUMENT = /^PK\x03\x04[^]{26,100}application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/
const OPEN_DOCUMENT_NAME = /\.(odt|ott|odm|ods|ots|odp|otp)$|opendocument\.(text|spreadsheet|presentation)/

/**
 * What a file is, by how it begins, and by its name only where that does not settle it: a name can be wrong, and a phone gives
 * some files none. Throws `FileProblem` for one that cannot be read. `head` is its first `HEAD_BYTES`, or all of a shorter one.
 */
export function kindOf(name: string, type: string, head: Uint8Array): Kind {
  if (head.length === 0) throw new FileProblem('empty')
  const lower = name.toLowerCase()
  const office = OFFICE.find(([, pattern]) => pattern.test(lower) || pattern.test(type))?.[0]
  const start = String.fromCharCode(...head.subarray(0, 1024))

  if (start.includes('%PDF-')) return 'pdf'
  if (OPEN_DOCUMENT.test(start)) return 'openDocument'
  if (start.startsWith('PK\x03\x04')) return office ?? (OPEN_DOCUMENT_NAME.test(lower) || OPEN_DOCUMENT_NAME.test(type) ? 'openDocument' : unsupported())
  // The container of the old Office files, and of a new one with a password. Which it is stands further inside.
  if (start.startsWith('\xd0\xcf\x11\xe0')) return 'oldOffice'
  if (/^(\x89PNG|\xff\xd8\xff|GIF8|BM|II\*\0|MM\0\*)/.test(start) || /^RIFF[^]{4}WEBP/.test(start)) return 'picture'
  const brand = /^[^]{4}ftyp([^]{4})/.exec(start)?.[1]
  if (brand) return /^(hei|hev|mif1|msf1|avi)/.test(brand) ? 'picture' : /^M4[AB]/.test(brand) ? unsupported() : 'video'
  if (start.startsWith('\x1aE\xdf\xa3') || /^RIFF[^]{4}AVI /.test(start)) return 'video'
  if (lower.endsWith('.svg') || type === 'image/svg+xml') return 'picture'
  if (start.startsWith('{\\rtf')) return 'rtf'
  if (looksLikeText(head)) return 'text'
  if (type.startsWith('image/')) return 'picture'
  return type.startsWith('video/') ? 'video' : unsupported()
}

function unsupported(): never {
  throw new FileProblem('unsupported')
}

/** No character that a text does not have. UTF-16 has zeros in it, and says at its start what it is. */
const looksLikeText = (head: Uint8Array) =>
  (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff) || !head.some((b) => b < 9 || (b > 13 && b < 27) || (b > 27 && b < 32))
