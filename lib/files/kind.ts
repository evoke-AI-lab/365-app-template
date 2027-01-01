import { FileProblem, type Why } from './types'

export type OfficeKind = 'word' | 'slides' | 'sheet'
/** What is read whole, and is made of sections. */
export type DocumentKind = OfficeKind | 'oldOffice' | 'rtf' | 'openDocument' | 'iwork'
export type Kind = 'picture' | 'pdf' | DocumentKind | 'video' | 'text'

/** How much of a file `kindOf` has to see. */
export const HEAD_BYTES = 4096

/** Which of the new Office files a zip is. One with an old name is opened by Office too. */
const OFFICE: [OfficeKind, RegExp][] = [
  ['word', /\.(doc|dot)[xm]?$|wordprocessingml/],
  ['slides', /\.(ppt|pps|pot)[xm]?$|presentationml/],
  ['sheet', /\.(xls|xlt)[xm]?$|spreadsheetml/],
]

/** MP3 with and without a title, AAC, WAV, Ogg and FLAC. */
const SOUND = /^(ID3[\x02-\x04]|\xff[\xe2-\xe7\xf0-\xfd]|RIFF[^]{4}WAVE|OggS\0|fLaC[\0\x80])/
/** PNG, JPEG, BMP, TIFF and WebP. A BMP has four zeros after its size, and a table of somebody's BMI has not. */
const PICTURE = /^(\x89PNG|\xff\xd8\xff|BM[^]{4}\0{4}|II\*\0|MM\0\*|RIFF[^]{4}WEBP)/
/** What Google Drive puts on a computer: the address of a document, and nothing of what it says. */
const GOOGLE = /\.g(doc|sheet|slides|draw|form)$/
/** Such a file says what it is as the first thing in its zip, unless somebody packed it again. */
const OPEN_DOCUMENT = /^PK\x03\x04[^]{26,100}application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/
const OPEN_DOCUMENT_NAME = /\.(odt|ott|odm|ods|ots|odp|otp)$|opendocument\.(text|spreadsheet|presentation)/
/** Pages, Keynote and Numbers, by name, type, or the names of the parts in it. */
const IWORK_NAME = /\.(pages|key|numbers|template|kth|nmbtemplate)$/, IWORK_TYPE = /apple\.(pages|keynote|numbers)|x-iwork/, IWORK_PART = /\bIndex(\.zip|\/[\w/-]+\.iwa)/

/**
 * What a file is, by how it begins, and by its name only where that does not settle it: a name can be wrong, and a phone gives
 * some files none. Throws `FileProblem` for one that cannot be read. `head` is its first `HEAD_BYTES`, or all of a shorter one.
 */
export function kindOf(name: string, type: string, head: Uint8Array): Kind {
  if (head.length === 0) throw new FileProblem('empty')
  const lower = name.toLowerCase()
  const office = OFFICE.find(([, pattern]) => pattern.test(lower) || pattern.test(type))?.[0]
  const start = String.fromCharCode(...head.subarray(0, 1024))
  const isText = looksLikeText(head)

  // Some programs put something before a PDF. A text may have these letters too, in a program that makes one.
  if (start.startsWith('%PDF-') || (start.includes('%PDF-') && (!isText || lower.endsWith('.pdf') || type === 'application/pdf'))) return 'pdf'
  if (OPEN_DOCUMENT.test(start)) return 'openDocument'
  if (start.startsWith('PK\x03\x04')) {
    if (office) return office
    if (OPEN_DOCUMENT_NAME.test(lower) || OPEN_DOCUMENT_NAME.test(type)) return 'openDocument'
    return IWORK_NAME.test(lower) || IWORK_TYPE.test(type) || IWORK_PART.test(start) ? 'iwork' : no('unsupported')
  }
  // The container of the old Office files, and of a new one with a password. Which it is stands further inside.
  if (start.startsWith('\xd0\xcf\x11\xe0')) return 'oldOffice'
  if (PICTURE.test(start) || (!isText && /^GIF8[79]a/.test(start))) return 'picture'
  const brand = /^\0[^]{3}ftyp([^]{4})/.exec(start)?.[1] // before it stands how long this part is, which is never much
  if (brand && /^(hei|hev|mif1|msf1|avi)/.test(brand)) return 'picture'
  if (/^M4[AB]/.test(brand ?? '') || (SOUND.test(start) && !type.startsWith('video/'))) no('sound')
  // A recording may be in the container of a video. Then only its type says so.
  if (brand || start.startsWith('\x1aE\xdf\xa3') || /^(RIFF[^]{4}AVI |OggS\0)/.test(start)) return type.startsWith('audio/') ? no('sound') : 'video'
  if (lower.endsWith('.svg') || type === 'image/svg+xml') return 'picture'
  if (start.startsWith('{\\rtf')) return 'rtf'
  if (isText) return GOOGLE.test(lower) ? no('google') : 'text'
  if (type.startsWith('image/')) return 'picture'
  if (type.startsWith('audio/')) no('sound')
  return type.startsWith('video/') ? 'video' : no('unsupported')
}

function no(why: Why): never {
  throw new FileProblem(why)
}

/** No character that a text does not have. UTF-16 has zeros in it, and says at its start what it is. */
const looksLikeText = (head: Uint8Array) =>
  (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff) || !head.some((b) => b < 9 || (b > 13 && b < 27) || (b > 27 && b < 32))
