import { FileProblem } from './types'

/**
 * The bytes of a file whose numbers have their small end first. What is not there cannot be read: a broken file says all sorts of
 * places and lengths, and each that lies past the end is `FileProblem('damaged')`. It takes little memory, because a file may be
 * read in millions of parts: they share the one `view`.
 */
export class Bytes {
  constructor(
    private readonly all: Uint8Array,
    private readonly view = new DataView(all.buffer, all.byteOffset, all.length),
    private readonly from = 0,
    readonly length = all.length,
  ) {}

  u8(at: number): number {
    return this.view.getUint8(this.place(at, 1))
  }

  u16(at: number): number {
    return this.view.getUint16(this.place(at, 2), true)
  }

  u32(at: number): number {
    return this.view.getUint32(this.place(at, 4), true)
  }

  /** None in a file is so large that it could not be counted to. */
  u64(at: number): number {
    return this.u32(at) + this.u32(at + 4) * 2 ** 32
  }

  i32(at: number): number {
    return this.view.getInt32(this.place(at, 4), true)
  }

  f64(at: number): number {
    return this.view.getFloat64(this.place(at, 8), true)
  }

  /** `length` bytes from `at` on, all of them there. */
  part(at: number, length: number): Uint8Array {
    const from = this.place(at, length)
    return this.all.subarray(from, from + length)
  }

  /** The same, to read numbers from. */
  within(at: number, length: number): Bytes {
    return new Bytes(this.all, this.view, this.place(at, length), length)
  }

  /** `count` characters of UTF-16. */
  utf16(at: number, count: number): string {
    return utf16.decode(this.part(at, count * 2))
  }

  /** Where `length` bytes from `at` on are in the whole. */
  private place(at: number, length: number): number {
    if (!(at >= 0 && length >= 0 && at + length <= this.length)) throw new FileProblem('damaged')
    return this.from + at
  }
}

const utf16 = new TextDecoder('utf-16le', { ignoreBOM: true })
