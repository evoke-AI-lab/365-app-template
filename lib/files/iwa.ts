import { Allowance, unpackedAllowance } from './allowance'
import { Bytes } from './bytes'
import { FileProblem } from './types'

/** One object of a Pages, Keynote or Numbers file. `type` is the number of what `message` is about. */
export type IwaObject = { type: number; message: Message }

/** Three bytes can stand for 64, and no more. What says that it becomes longer than this is broken. */
const MOST_TIMES = 22
/**
 * A value takes two bytes of the file and up to three hundred of memory, so they are counted too. The largest template of Apple has
 * 19,000. In a file of Numbers a row has 8, and each text that is not the same as another one 4. So this is enough for 160,000 rows with
 * one column of such texts and for just under 100,000 with three, and takes half a gigabyte.
 */
const MOST_VALUES = 2_000_000

/** The objects in the `.iwa` parts of a file of `size` bytes, by the numbers with which they name each other, in their order. Throws `FileProblem`. */
export function objectsOf(parts: Uint8Array[], size: number): Map<number, IwaObject> {
  const objects = new Map<number, IwaObject>()
  const values = new Allowance(MOST_VALUES, 'tooLong'), bytes = unpackedAllowance(size)
  for (const part of parts) {
    for (const reader = new Reader(new Bytes(unpacked(new Reader(new Bytes(part)), bytes))); !reader.isAtEnd; ) {
      values.take(1)
      const head = new Message(reader.bytes(reader.number()), values)
      // More than one message only says what an older version of the program would not know.
      for (const [n, about] of head.messages(2).entries()) {
        const message = new Message(reader.bytes(about.number(3) ?? 0), values)
        if (n === 0) objects.set(head.number(1) ?? 0, { type: about.number(1) ?? 0, message })
      }
    }
  }
  return objects
}

/** A message of Protocol Buffers: values by the number of their field, and not a word about what they mean. */
export class Message {
  private read: Map<number, (number | Bytes)[]> | null = null

  /** `allowed` counts the values of the whole file. */
  constructor(private readonly all: Bytes, private readonly allowed: Allowance) {}

  number(field: number): number | undefined {
    return this.values(field).find((value) => typeof value === 'number')
  }

  bytes(field: number): Bytes | undefined {
    return this.values(field).find((value) => typeof value !== 'number')
  }

  message(field: number): Message | undefined {
    return this.messages(field)[0]
  }

  messages(field: number): Message[] {
    return this.values(field).flatMap((value) => (typeof value === 'number' ? [] : new Message(value, this.allowed)))
  }

  text(field: number): string {
    return this.values(field).map((value) => (typeof value === 'number' ? '' : UTF_8.decode(value.part(0, value.length)))).join('')
  }

  /** The numbers of the objects that a field names. Each message goes as soon as it is read: together they would take a gigabyte. */
  references(field: number): number[] {
    return this.values(field).flatMap((value) => (typeof value === 'number' ? [] : (new Message(value, this.allowed).number(1) ?? [])))
  }

  /** The fields are read when somebody asks for one: most objects of a file are about its looks. */
  private values(field: number): (number | Bytes)[] {
    if (!this.read) {
      this.read = new Map()
      for (const reader = new Reader(this.all); !reader.isAtEnd; ) {
        this.allowed.take(1)
        const key = reader.number()
        const value = reader.value(key % 8)
        const same = this.read.get(Math.floor(key / 8))
        if (same) same.push(value)
        else this.read.set(Math.floor(key / 8), [value])
      }
    }
    return this.read.get(field) ?? []
  }
}

const UTF_8 = new TextDecoder()

/** Reads one thing after the other. */
class Reader {
  private at = 0

  constructor(private readonly all: Bytes) {}

  get isAtEnd(): boolean {
    return this.at >= this.all.length
  }

  get length(): number {
    return this.all.length
  }

  bytes(length: number): Bytes {
    this.at += length
    return this.all.within(this.at - length, length)
  }

  part = (length: number): Uint8Array => this.bytes(length).part(0, length)

  /** A number of a fixed width, its small end first. */
  whole(width: number): number {
    let number = 0
    for (let n = 0; n < width; n++) number += this.all.u8(this.at++) * 256 ** n
    return number
  }

  /** A number in as few bytes as it needs: 7 bits in each, and the eighth says whether another one follows. */
  number(): number {
    let number = 0
    for (let n = 0; n < 10; n++) {
      const byte = this.whole(1)
      number += (byte & 127) * 128 ** n
      if (byte < 128) return number
    }
    throw new FileProblem('damaged')
  }

  /** The value of a field, by the way in which it is written. */
  value(way: number): number | Bytes {
    if (way === 0) return this.number()
    if (way === 1) return this.bytes(8)
    if (way === 2) return this.bytes(this.number())
    if (way === 5) return this.bytes(4)
    throw new FileProblem('damaged')
  }
}

/** An `.iwa` part is a row of blocks, each after a zero and its length, and packed in the way of Snappy without its usual frame. */
function unpacked(reader: Reader, allowed: Allowance): Uint8Array {
  const blocks: Uint8Array[] = []
  while (!reader.isAtEnd) {
    if (reader.whole(1) !== 0) throw new FileProblem('damaged')
    blocks.push(unpackedBlock(new Reader(reader.bytes(reader.whole(3))), allowed))
  }
  const all = new Uint8Array(blocks.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const block of blocks) {
    all.set(block, at)
    at += block.length
  }
  return all
}

function unpackedBlock(reader: Reader, allowed: Allowance): Uint8Array {
  const length = reader.number()
  if (length > reader.length * MOST_TIMES) throw new FileProblem('damaged')
  allowed.take(length)
  const all = new Uint8Array(length)
  let at = 0
  while (!reader.isAtEnd) {
    const mark = reader.whole(1), way = mark & 3
    if (way === 0) {
      // Bytes as they are. How many stands in the mark, or in the 1 to 4 bytes after it.
      const count = 1 + (mark >> 2 < 60 ? mark >> 2 : reader.whole((mark >> 2) - 59))
      if (at + count > length) throw new FileProblem('damaged')
      all.set(reader.part(count), at)
      at += count
    } else {
      // Bytes that were there before, so many places back. They may be among those that are being written.
      const count = way === 1 ? 4 + ((mark >> 2) & 7) : 1 + (mark >> 2)
      const back = way === 1 ? (mark >> 5) * 256 + reader.whole(1) : reader.whole(way === 2 ? 2 : 4)
      if (back === 0 || back > at || at + count > length) throw new FileProblem('damaged')
      for (const end = at + count; at < end; at++) all[at] = all[at - back]
    }
  }
  if (at !== length) throw new FileProblem('damaged')
  return all
}
