import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// For the tests only: files that other programs wrote, and a container for what a test writes itself.

/** One of the files beside this one. Its name says which program wrote it. */
export const fixture = (name: string): Uint8Array<ArrayBuffer> => new Uint8Array(readFileSync(join(import.meta.dirname, name)))

const END = 0xfffffffe, FREE = 0xffffffff

/** The container of the old Office files with these streams in it, in sectors of 512 or 4096 bytes. */
export function compound(streams: Record<string, Uint8Array>, size: 512 | 4096 = 512): Uint8Array<ArrayBuffer> {
  const names = Object.keys(streams)
  const sectorsFor = (length: number) => Math.ceil(length / size)
  const perSector = size / 4
  const contents = [new Uint8Array((names.length + 1) * 128), ...names.map((name) => streams[name])]
  const used = contents.reduce((sum, { length }) => sum + sectorsFor(length), 0)
  // The table has a place for each sector, its own and those of the list that names them too.
  let tables = 1, lists = 0
  while (tables * perSector < used + tables + lists) {
    tables++
    lists = Math.ceil(Math.max(0, tables - 109) / (perSector - 1))
  }

  const file = new Uint8Array((1 + tables + lists + used) * size)
  const view = new DataView(file.buffer)
  const u32 = (at: number, value: number) => view.setUint32(at, value, true)
  const next = (sector: number, value: number) => u32(size + sector * 4, value)
  file.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
  view.setUint16(0x1e, Math.log2(size), true)
  u32(0x3c, END)
  u32(0x44, lists ? tables : END)
  u32(0x48, lists)
  for (let n = 0; n < 109; n++) u32(0x4c + n * 4, n < tables ? n : FREE)
  for (let n = 0; n < lists; n++) {
    const at = (1 + tables + n) * size
    for (let k = 0; k < perSector - 1; k++) u32(at + k * 4, 109 + n * (perSector - 1) + k < tables ? 109 + n * (perSector - 1) + k : FREE)
    u32(at + size - 4, n + 1 < lists ? tables + n + 1 : END)
  }

  // Each stream lies in one piece. The directory is the first of them, and its entries hang on each other's right side.
  let sector = tables + lists
  u32(0x30, sector)
  const directory = (1 + sector) * size
  const entry = (n: number, name: string, kind: number) => {
    const at = directory + n * 128
    for (const [i, c] of [...name].entries()) view.setUint16(at + i * 2, c.charCodeAt(0), true)
    view.setUint16(at + 64, name.length * 2 + 2, true)
    file[at + 66] = kind
    for (const link of [68, 72, 76]) u32(at + link, FREE)
    return at
  }
  u32(entry(0, 'Root Entry', 5) + 76, names.length ? 1 : FREE)
  for (const [n, content] of contents.entries()) {
    if (n > 0) {
      const at = entry(n, names[n - 1], 2)
      u32(at + 72, n < names.length ? n + 1 : FREE)
      u32(at + 116, sector)
      u32(at + 120, content.length)
      file.set(content, (1 + sector) * size)
    }
    for (let left = sectorsFor(content.length); left > 0; left--) next(sector, left > 1 ? ++sector : (sector++, END))
  }
  return file
}
