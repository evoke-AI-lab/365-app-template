import type { Bytes } from './bytes'
import { hidesText, type HidingStyle } from './hiding-style'
import { looksOf } from './old-word-changes'

/** The kinds of styles that can hide a text. That of a paragraph says first how the paragraph looks, and then how its characters do. */
const OF_PARAGRAPHS = 1, OF_CHARACTERS = 2
const AS_ITS_BASE = 0x80

/** The numbers of the styles that hide their text, from the list of all styles of a Word 97–2003 file. */
export function hidingStyles(list: Bytes): Set<number> {
  if (list.length === 0) return new Set()
  const styles = new Map<number, HidingStyle<number>>()
  const count = list.u16(2), headLength = list.u16(4)
  let at = 2 + list.u16(0)
  for (let n = 0; n < count; n++) {
    const length = list.u16(at)
    if (length) styles.set(n, styleOf(list.within(at + 2, length), headLength))
    at += 2 + length + (length % 2)
  }
  return new Set([...styles.keys()].filter((n) => hidesText(styles, n)))
}

function styleOf(style: Bytes, headLength: number): HidingStyle<number> {
  const kind = style.u16(2) & 0xf, base = style.u16(2) >> 4
  if (kind !== OF_PARAGRAPHS && kind !== OF_CHARACTERS) return { base }
  let at = headLength + 2 + style.u16(headLength) * 2 + 2 // its name
  if (kind === OF_PARAGRAPHS) {
    const length = style.u16(at)
    at += 2 + length + (length % 2)
  }
  const { hidden = AS_ITS_BASE } = looksOf(style.within(at + 2, style.u16(at)))
  return { base, hides: hidden === AS_ITS_BASE ? undefined : hidden !== 0 }
}
