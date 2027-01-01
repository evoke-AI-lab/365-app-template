import { strToU8, zipSync } from 'fflate'

// For the tests only: writes what Pages, Keynote and Numbers write, without a word more than a test needs.

/** The fields of a message by their numbers. A list is a field that is there more than once, and `{ 1: id }` names an object. */
export type Fields = { [field: number]: Value | Value[] }
type Value = number | string | Uint8Array | Fields
export type Objects = [id: number, type: number, fields: Fields][]

/** A file with these objects in it, and other parts beside them. */
export const iwork = (objects: Objects, more: Record<string, Uint8Array> = {}): Uint8Array =>
  zipSync({ 'Index/Document.iwa': iwa(objects), ...more })

/** The part of a file that has these objects. */
export const iwa = (objects: Objects): Uint8Array => block(joined(objects.flatMap(([id, type, fields]) => {
  const message = messageOf(fields)
  const head = messageOf({ 1: id, 2: { 1: type, 3: message.length } })
  return [varint(head.length), head, message]
})))

/** Packed bytes of which nothing was made smaller: Snappy lets a program do that. */
export const block = (bytes: Uint8Array): Uint8Array => framed(joined([varint(bytes.length), Uint8Array.of(62 << 2), little(bytes.length - 1, 3), bytes]))

/** What stands before each packed block of an `.iwa` part. */
export const framed = (packed: Uint8Array): Uint8Array => joined([Uint8Array.of(0), little(packed.length, 3), packed])

function messageOf(fields: Fields): Uint8Array {
  return joined(Object.entries(fields).flatMap(([field, values]) => (Array.isArray(values) ? values : [values]).flatMap((value) => {
    if (typeof value === 'number') return [varint(Number(field) * 8), varint(value)]
    const bytes = typeof value === 'string' ? strToU8(value) : value instanceof Uint8Array ? value : messageOf(value)
    return [varint(Number(field) * 8 + 2), varint(bytes.length), bytes]
  })))
}

/** A number in as few bytes as it needs. */
export function varint(number: number): Uint8Array {
  const bytes: number[] = []
  for (; number > 127; number = Math.floor(number / 128)) bytes.push((number % 128) + 128)
  return Uint8Array.from([...bytes, number])
}

/** A number in so many bytes, its small end first. */
export const little = (number: number, width: number): Uint8Array => Uint8Array.from({ length: width }, (_, n) => Math.floor(number / 256 ** n) % 256)

export function joined(parts: Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}
