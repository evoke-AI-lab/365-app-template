import type { Bytes } from './bytes'

const TABLE_SHAPE = 0xd608, TABS = 0xc615
/** How long the value of a change is, by the highest three bits of its number. 6 says it itself. */
const VALUE_LENGTH = [1, 1, 2, 4, 2, 2, 0, 3]
const DELETED = 0x0800, HIDDEN = 0x083c, STYLE = 0x4a30, FONT = 0x4a4f, SYMBOL = 0x6a09
/** A change for a whole piece of the text may be said by a short number of its own. */
const SHORT = new Map([[0x41, DELETED], [0x5c, HIDDEN]])

/** What matters here of the look of characters. What is not there is not said, and holds as it was. `hidden` is for `isHidden`, and `symbol` is one that somebody inserted. */
export type Looks = { isDeleted?: boolean; hidden?: number; style?: number; font?: number; symbol?: { font: number; number: number } }

/** The changes to a look that stand after each other in a Word 97–2003 file, each by its number and with its value. */
export function* changesOf(bytes: Bytes): Generator<{ number: number; value: Bytes }> {
  for (let at = 0; at + 2 < bytes.length; ) {
    const number = bytes.u16(at)
    at += 2
    let length = VALUE_LENGTH[number >> 13]
    if (number === TABLE_SHAPE) length = bytes.u16(at) + 1
    else if (number >> 13 === 6) length = bytes.u8(at) + 1
    // The longest change of the tabulator does not fit its own length, and nothing that matters comes after it.
    if (number === TABS && length === 256) return
    yield { number, value: bytes.within(at, length) }
    at += length
  }
}

export function looksOf(changes: Bytes): Looks {
  const looks: Looks = {}
  for (const { number, value } of changesOf(changes)) {
    if (number === STYLE) looks.style = value.u16(0)
    else if (number === FONT) looks.font = value.u16(0)
    else if (number === SYMBOL) looks.symbol = { font: value.u16(0), number: value.u16(2) }
    else change(looks, number, value.u8(0))
  }
  return looks
}

/** The look that a whole piece has, by the two bytes about it. `lists` are the changes that stand before all pieces. */
export function looksOfPiece(about: number, lists: Bytes[]): Looks {
  const looks: Looks = {}
  if (about & 1) return lists[about >> 1] ? looksOf(lists[about >> 1]) : looks
  const number = SHORT.get((about >> 1) & 0x7f)
  if (number !== undefined) change(looks, number, about >> 8)
  return looks
}

function change(looks: Looks, number: number, value: number): void {
  if (number === DELETED) looks.isDeleted = value !== 0
  else if (number === HIDDEN) looks.hidden = value
}

/** Whether a text is hidden whose style says `byStyle`: 1 is yes, 0 is no, 0x80 is as the style, and 0x81 is the other way round. */
export function isHidden(hidden: number | undefined, byStyle: boolean): boolean {
  if (hidden === undefined || hidden === 0x80) return byStyle
  return hidden === 0x81 ? !byStyle : hidden !== 0
}
