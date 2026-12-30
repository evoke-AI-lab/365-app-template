/** Characters that nearly every Chinese text has. With the wrong encoding others come out. */
const COMMON = /[的一是不了在有人我他中大小上下年月日和學生這個們為國学这个们为国]/g

/**
 * The text of a file, whatever wrote it: UTF-8, UTF-16 with its mark, and otherwise the two encodings that older Chinese
 * programs use, such as Excel in Hong Kong when it saves a CSV. Bytes can be right in both of these: the one with more of the
 * characters that every text has is taken, and Big5 when neither has any.
 */
export function decodeText(bytes: Uint8Array): string {
  const as = (encoding: string, fatal = true) => {
    try {
      return new TextDecoder(encoding, { fatal }).decode(bytes)
    } catch {
      return null
    }
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le', false)!
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be', false)!
  const utf8 = as('utf-8')
  if (utf8 !== null) return utf8
  const common = (text: string | null) => (text === null ? -1 : (text.match(COMMON)?.length ?? 0))
  const [big5, gb18030] = [as('big5'), as('gb18030')]
  return (common(gb18030) > common(big5) ? gb18030 : big5) ?? as('utf-8', false)!
}
