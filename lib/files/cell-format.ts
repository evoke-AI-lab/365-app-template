import { KNOWN_FORMATS, shownBy, type Shown } from './number-format'

/**
 * Gives what the cells of an Excel file show, by the number of their style. `own` are the formats that the file writes down, by their
 * numbers, and `styles` the number of the format of each style. Both may still be filled. A format is looked at when the first cell has
 * it, and once: a small file can have half a million of them, and no cell for any.
 */
export function cellFormats(own: Map<number, string>, styles: number[]): (style: number) => Shown {
  const known = new Map<number, Shown>()
  return (style) => {
    const id = styles[style] ?? NaN
    if (!known.has(id)) {
      const code = own.get(id)
      known.set(id, (code === undefined ? null : shownBy(code)) ?? KNOWN_FORMATS.get(id) ?? null)
    }
    return known.get(id) ?? null
  }
}
