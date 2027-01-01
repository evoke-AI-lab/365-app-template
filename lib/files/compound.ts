import { Bytes } from './bytes'
import { FileProblem } from './types'

/** Where the header says how the file is laid out. A place is always the number of a sector. */
const SECTOR_SHIFT = 0x1e, DIRECTORY = 0x30, LEAST_SIZE = 0x38, MINI_TABLE = 0x3c, MORE_TABLE = 0x44, MORE_COUNT = 0x48, TABLE = 0x4c
/** The header has room for this many sectors of the table; a larger file has the rest in a chain. */
const IN_HEADER = 109
/** From here on a number is no sector, but the end of a chain or a mark of the table itself. */
const NO_SECTOR = 0xfffffffa
const MINI_SECTOR = 64
/** An entry of the directory: its size, and the kinds of it that matter. */
const ENTRY = 128, STREAM = 2, ROOT = 5
const NO_ENTRY = 0xffffffff

/**
 * Opens the container of the old Office files: a small file system in one file, with a table that chains its sectors. Gives a
 * stream by its name, from the top folder only: a document that lies within another has the same names in a folder of its own.
 */
export function openCompound(file: Uint8Array): (name: string) => Bytes | undefined {
  const bytes = new Bytes(file)
  const shift = bytes.u16(SECTOR_SHIFT)
  if (shift !== 9 && shift !== 12) throw new FileProblem('damaged')
  const size = 1 << shift
  const count = Math.ceil(file.length / size) - 1
  const joined = (chain: number[]) => {
    const whole = new Uint8Array(chain.length * size)
    for (const [i, n] of chain.entries()) {
      if (n >= count) throw new FileProblem('damaged')
      // The last one may be shorter than the others, because not every program fills it up.
      whole.set(file.subarray((n + 1) * size, (n + 2) * size), i * size)
    }
    return new Bytes(whole)
  }

  const table = tableOf()
  const directory = joined(chained(table, bytes.u32(DIRECTORY)))
  const root = [...entries(directory)].find(({ kind }) => kind === ROOT)
  if (!root) throw new FileProblem('damaged')
  const top = childrenOf(directory, root.child)
  const leastSize = bytes.u32(LEAST_SIZE)

  return (name) => {
    const entry = top.get(name.toLowerCase())
    if (!entry) return undefined
    const { start, length } = entry
    if (length > file.length) throw new FileProblem('damaged')
    if (length === 0) return new Bytes(new Uint8Array())
    return length < leastSize ? small(start, length) : joined(chained(table, start)).within(0, length)
  }

  /** For each sector the one that comes after it. The table is itself in sectors, which the header and a chain of its own name. */
  function tableOf(): Uint32Array {
    const places = Array.from({ length: IN_HEADER }, (_, n) => bytes.u32(TABLE + n * 4))
    const last = size / 4 - 1
    let next = bytes.u32(MORE_TABLE)
    for (let left = bytes.u32(MORE_COUNT); left > 0 && next < NO_SECTOR; left--) {
      if (places.length > count) throw new FileProblem('damaged')
      const more = joined([next])
      for (let n = 0; n < last; n++) places.push(more.u32(n * 4))
      next = more.u32(last * 4)
    }
    const parts = joined(places.filter((n) => n < NO_SECTOR).slice(0, count))
    return Uint32Array.from({ length: Math.min(count, parts.length / 4) }, (_, n) => parts.u32(n * 4))
  }

  /** A stream below `leastSize` lies in sectors of 64 bytes, all within one stream that belongs to the root. */
  function small(start: number, length: number): Bytes {
    const parts = joined(chained(table, bytes.u32(MINI_TABLE)))
    const miniTable = Uint32Array.from({ length: parts.length / 4 }, (_, n) => parts.u32(n * 4))
    const all = joined(chained(table, root!.start))
    const whole = new Uint8Array(Math.ceil(length / MINI_SECTOR) * MINI_SECTOR)
    const chain = chained(miniTable, start).slice(0, whole.length / MINI_SECTOR)
    chain.forEach((n, i) => whole.set(all.part(n * MINI_SECTOR, MINI_SECTOR), i * MINI_SECTOR))
    return new Bytes(whole).within(0, chain.length * MINI_SECTOR).within(0, length)
  }
}

/** The sectors from `start` to the end of its chain. One that comes back to itself never ends, so none is longer than the table. */
function chained(table: Uint32Array, start: number): number[] {
  const chain: number[] = []
  for (let n = start; n < NO_SECTOR; n = table[n]) {
    if (n >= table.length || chain.length >= table.length) throw new FileProblem('damaged')
    chain.push(n)
  }
  return chain
}

type Entry = { name: string; kind: number; left: number; right: number; child: number; start: number; length: number }

function* entries(directory: Bytes): Generator<Entry> {
  for (let at = 0; at + ENTRY <= directory.length; at += ENTRY) {
    const nameLength = Math.min(directory.u16(at + 64), 64)
    yield {
      name: directory.utf16(at, Math.max(0, nameLength / 2 - 1)).toLowerCase(),
      kind: directory.u8(at + 66),
      left: directory.u32(at + 68), right: directory.u32(at + 72), child: directory.u32(at + 76),
      start: directory.u32(at + 116), length: directory.u32(at + 120),
    }
  }
}

/** The streams of one folder, which hang together as a tree. */
function childrenOf(directory: Bytes, first: number): Map<string, Entry> {
  const all = [...entries(directory)]
  const found = new Map<string, Entry>()
  const seen = new Set<number>()
  const next = [first]
  while (next.length > 0) {
    const n = next.pop()!
    if (n === NO_ENTRY || seen.has(n)) continue
    seen.add(n)
    const entry = all[n]
    if (!entry) throw new FileProblem('damaged')
    if (entry.kind === STREAM) found.set(entry.name, entry)
    next.push(entry.left, entry.right)
  }
  return found
}
