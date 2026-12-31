import { FileProblem } from './types'

/**
 * The bytes of a file whose numbers have their small end first. What is not there cannot be read: a broken file says all sorts of
 * places and lengths, and each that lies past the end is `FileProblem('damaged')`.
 */
export class Bytes {
  readonly length: number
  private readonly view: DataView

  constructor(private readonly all: Uint8Array) {
    this.length = all.length
    this.view = new DataView(all.buffer, all.byteOffset, all.length)
  }

  u8 = (at: number) => this.view.getUint8(this.checked(at, 1))
  u16 = (at: number) => this.view.getUint16(this.checked(at, 2), true)
  u32 = (at: number) => this.view.getUint32(this.checked(at, 4), true)
  i32 = (at: number) => this.view.getInt32(this.checked(at, 4), true)
  f64 = (at: number) => this.view.getFloat64(this.checked(at, 8), true)
  /** `length` bytes from `at` on, all of them there. */
  part = (at: number, length: number) => this.all.subarray(this.checked(at, length), at + length)
  /** The same, to read numbers from. */
  within = (at: number, length: number) => new Bytes(this.part(at, length))
  /** `count` characters of UTF-16. */
  utf16 = (at: number, count: number) => utf16.decode(this.part(at, count * 2))

  private checked(at: number, length: number): number {
    if (at < 0 || length < 0 || at + length > this.length) throw new FileProblem('damaged')
    return at
  }
}

const utf16 = new TextDecoder('utf-16le', { ignoreBOM: true })
