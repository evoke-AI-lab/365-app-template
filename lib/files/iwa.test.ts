import { describe, expect, it } from 'vitest'
import { block, framed, iwa, joined, little } from './fixtures/iwa'
import { objectsOf } from './iwa'
import { FileProblem } from './types'

const objectsIn = (...parts: Uint8Array[]) => objectsOf(parts, joined(parts).length)
const text = (bytes: string) => Uint8Array.from(bytes, (c) => c.charCodeAt(0))
const damaged = expect.objectContaining({ why: 'damaged' })

describe('objectsOf', () => {
  it('gives the objects of all parts by their numbers, with the values, the texts and the messages in them', () => {
    const objects = objectsIn(iwa([[1, 10_000, { 4: { 1: 300 } }]]), iwa([[300, 2001, { 1: 0, 3: ['水 ', 'water'], 9: { 1: [{ 1: 5 }, { 1: 70_000 }] } }]]))
    expect([...objects.keys()]).toEqual([1, 300])
    expect(objects.get(1)!.type).toBe(10_000)
    expect(objects.get(1)!.message.references(4)).toEqual([300])
    const { message } = objects.get(300)!
    expect([message.number(1), message.text(3), message.number(8), message.text(8)]).toEqual([0, '水 water', undefined, ''])
    expect(message.message(9)!.messages(1).map((run) => run.number(1))).toEqual([5, 70_000])
  })

  it('unpacks what Snappy made smaller, also where a piece repeats itself while it is written', () => {
    // An object whose text is "ab" eight times: the first as it is, then 10 bytes that copy it, and 4 that copy those.
    const head = Uint8Array.of(8, 8, 5, 18, 4, 8, 1, 24, 18)
    const body = Uint8Array.of(26, 16) // field 3, 16 bytes
    const start = joined([head, body, text('ab')])
    const packed = joined([
      Uint8Array.of(start.length + 14), Uint8Array.of((start.length - 1) << 2), start,
      Uint8Array.of(((10 - 1) << 2) | 2), little(2, 2), // 10 bytes from 2 back
      Uint8Array.of(((4 - 4) << 2) | 1, 4), // 4 bytes from 4 back
    ])
    expect(objectsIn(framed(packed)).get(5)!.message.text(3)).toBe('ab'.repeat(8))
  })

  it('is too long for a browser when it has millions of values with nothing in them, each of two bytes', () => {
    const empty = new Uint8Array(12_000_000)
    for (let at = 0; at < empty.length; at += 2) empty[at] = 10 // field 1, and 0 bytes
    const [{ message }] = objectsIn(iwa([[1, 1, { 2: empty }]])).values()
    expect(() => message.message(2)!.message(1)).toThrow(expect.objectContaining({ why: 'tooLong' }))
    expect(() => objectsIn(block(new Uint8Array(6_000_000)))).toThrow(expect.objectContaining({ why: 'tooLong' }))
  })

  it('ends at a length, a place or a number that cannot be', () => {
    const whole = iwa([[1, 1, { 3: 'text' }]])
    const broken = {
      'a block without its zero': joined([Uint8Array.of(1), whole.slice(1)]),
      'a block that is longer than the file': framed(new Uint8Array(9)).slice(0, 8),
      'more bytes than so few can stand for': framed(Uint8Array.of(0xff, 0xff, 0xff, 0x7f, 0)),
      'a copy of what was not there yet': framed(Uint8Array.of(8, 0, 97, (6 << 2) | 2, 9, 0)),
      'a copy of nothing': framed(Uint8Array.of(8, 0, 97, (6 << 2) | 2, 0, 0)),
      'fewer bytes than it says': framed(Uint8Array.of(8, 0, 97)),
      'a message that is longer than what is left': block(Uint8Array.of(100, 8, 1)),
      'a number without an end': block(new Uint8Array(40).fill(0xff)),
      'a field of a kind that is not there': block(Uint8Array.of(1, 7)),
    }
    for (const [what, part] of Object.entries(broken)) expect(() => objectsIn(part), what).toThrow(FileProblem)
    expect(() => objectsIn(whole.slice(0, -1))).toThrow(damaged)
  })
})
