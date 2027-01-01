import { Inflate, strFromU8 } from 'fflate'
import { unpackedAllowance } from './allowance'
import { Bytes } from './bytes'
import { FileProblem } from './types'

/** What ends a zip and says where its list is. One with room for more than 4 GB has another end, and its place, before this one. */
const END = 0x06054b50, LARGE_END = 0x06064b50, LARGE_END_PLACE = 0x07064b50
/** The end is so long, and after it there may be a remark of this length. */
const END_BYTES = 22, MOST_REMARK_BYTES = 0xffff
/** What stands in the list for a number that needs 8 bytes, and the kind of the field that has those. */
const LARGE = 0xffffffff, LARGE_NUMBERS = 1
/** The two ways in which a part lies in a zip. Office and the others use no third. */
const AS_IT_IS = 0, DEFLATED = 8
const IS_UTF_8 = 0x0800
/** So much of a part is unpacked before the next look at how long it has become. */
const STEP_BYTES = 65_536

type Part = { name: string; way: number; size: number; packed: number; at: number }

/** The parts of a zip that `isWanted` asks for, unpacked. `size` is that of the whole file when the zip lies in another one. Throws `FileProblem`. */
export function unzipped(file: Uint8Array, isWanted: (path: string) => boolean, size = file.length): Record<string, Uint8Array<ArrayBuffer>> {
  const zip = new Bytes(file)
  const wanted = [...partsOf(zip)].filter(({ name }) => isWanted(name))
  // The list says how large each part will be, so nothing is unpacked of a file that is refused.
  const allowed = unpackedAllowance(size)
  for (const part of wanted) allowed.take(Math.max(part.packed, part.size))
  const parts: Record<string, Uint8Array<ArrayBuffer>> = Object.create(null)
  for (const part of wanted) parts[part.name] = unpacked(zip, part)
  return parts
}

/** What is in a zip, by the names of its parts. Throws `FileProblem`. */
export const pathsIn = (file: Uint8Array): string[] => [...partsOf(new Bytes(file))].map(({ name }) => name)

function* partsOf(zip: Bytes): Generator<Part> {
  let { count, at } = listOf(zip)
  for (; count > 0; count--) {
    const more = at + 46 + zip.u16(at + 28), after = more + zip.u16(at + 30)
    const name = strFromU8(zip.part(at + 46, zip.u16(at + 28)), !(zip.u16(at + 8) & IS_UTF_8))
    const large = largeNumbers(zip, more, after)
    const whole = (number: number) => (number === LARGE ? large.next().value : number)
    yield { name, way: zip.u16(at + 10), size: whole(zip.u32(at + 24)), packed: whole(zip.u32(at + 20)), at: whole(zip.u32(at + 42)) }
    at = after + zip.u16(at + 32)
  }
}

/** Where the list of a zip is, and how many parts are in it. */
function listOf(zip: Bytes): { count: number; at: number } {
  const last = zip.length - END_BYTES
  let end = last
  while (zip.u32(end) !== END) if (last - --end > MOST_REMARK_BYTES) throw new FileProblem('damaged')
  const large = end >= 20 && zip.u32(end - 20) === LARGE_END_PLACE ? zip.u64(end - 12) : -1
  return large >= 0 && zip.u32(large) === LARGE_END ? { count: zip.u32(large + 32), at: zip.u64(large + 48) } : { count: zip.u16(end + 8), at: zip.u32(end + 16) }
}

/** The numbers of 8 bytes among what else is said of a part. Only those are there for which the list had no room. */
function* largeNumbers(zip: Bytes, from: number, to: number): Generator<number, never> {
  while (from < to && zip.u16(from) !== LARGE_NUMBERS) from += 4 + zip.u16(from + 2)
  for (let at = from + 4; ; at += 8) yield zip.u64(at)
}

function unpacked(zip: Bytes, { way, size, packed, at }: Part): Uint8Array<ArrayBuffer> {
  const bytes = zip.part(at + 30 + zip.u16(at + 26) + zip.u16(at + 28), packed)
  if (way === AS_IT_IS) return bytes.slice()
  if (way !== DEFLATED) throw new FileProblem('damaged')
  // In steps, because a part may be longer than the list says. `unzipSync` cuts the rest off without a word.
  const all = new Uint8Array(size)
  let length = 0
  const stream = new Inflate((some) => {
    if (length + some.length > size) throw new FileProblem('damaged')
    all.set(some, length)
    length += some.length
  })
  try {
    for (let from = 0; from < packed; from += STEP_BYTES) stream.push(bytes.subarray(from, from + STEP_BYTES), from + STEP_BYTES >= packed)
  } catch {
    throw new FileProblem('damaged')
  }
  if (length !== size) throw new FileProblem('damaged')
  return all
}
