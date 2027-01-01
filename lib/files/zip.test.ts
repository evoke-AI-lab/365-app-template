import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { unzipped } from './zip'

const damaged = expect.objectContaining({ why: 'damaged' })
const isAny = () => true

describe('unzipped', () => {
  it('gives the parts that somebody asks for, and no others', () => {
    const file = zipSync({ 'a.xml': strToU8('a'), 'b.png': strToU8('b') })
    expect(unzipped(file, (path) => path.endsWith('.xml'))).toEqual({ 'a.xml': strToU8('a') })
  })

  it('says of a broken file that it is damaged, and does not unpack one that says it is larger than any document', () => {
    const file = zipSync({ 'a.xml': new Uint8Array(2_000_000) })
    expect(() => unzipped(file.subarray(0, 30), isAny)).toThrow(damaged)
    // The same small part, a thousand times in the list at the end of the zip.
    const view = new DataView(file.buffer, file.byteOffset, file.length)
    const list = view.getUint32(file.length - 6, true), entry = file.slice(list, -22), times = 1000
    const large = new Uint8Array(list + entry.length * times + 22)
    large.set(file.subarray(0, list))
    for (let n = 0; n < times; n++) large.set(entry, list + n * entry.length)
    large.set(file.subarray(-22), large.length - 22)
    new DataView(large.buffer).setUint16(large.length - 14, times, true)
    expect(() => unzipped(large, isAny)).toThrow(damaged)
    expect(unzipped(large, () => false)).toEqual({})
  })
})
