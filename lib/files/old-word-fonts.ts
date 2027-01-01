import type { Bytes } from './bytes'
import { isPictureFont } from './symbol-font'

/** Where the name of a font stands, after what Windows needs to find another one like it. */
const NAME = 40

/** Those fonts of a Word 97–2003 file that have pictures in the places of letters, by their numbers. `list` has all its fonts. */
export function pictureFonts(list: Bytes): Map<number, string> {
  const fonts = new Map<number, string>()
  const count = list.length > 4 ? list.u16(0) : 0
  for (let n = 0, at = 4; n < count; n++) {
    const length = list.u8(at) + 1
    if (length > NAME) {
      const name = list.within(at, length).utf16(NAME, Math.floor((length - NAME) / 2)).split('\0', 1)[0]
      if (isPictureFont(name)) fonts.set(n, name)
    }
    at += length
  }
  return fonts
}
