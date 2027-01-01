import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { unzipped } from './zip'

const damaged = expect.objectContaining({ why: 'damaged' }), tooLong = expect.objectContaining({ why: 'tooLong' })
const isAny = () => true
/** Two parts in a zip that Python made as if it were larger than 4 GB: each number that could be large has 8 bytes. */
const LARGE = 'UEsDBC0AAAAIAAAAIV6+BWCY//////////8FABQAYS54bWwBABAAyAAAAAAAAAAJAAAAAAAAAMvPS1XIHwYYAFBLAwQtAAAICAAAACFeKn9n6f//////////BwAUAOWtly54bWwBABAAyAAAAAAAAAAJAAAAAAAAACspz1coGQYYAFBLAQItAy0AAAAIAAAAIV6+BWCY//////////8FABQAAAAAAAAAAACAAQAAAABhLnhtbAEAEADIAAAAAAAAAAkAAAAAAAAAUEsBAi0DLQAACAgAAAAhXip/Z+n//////////wcAHAAAAAAAAAAAAIAB/////+Wtly54bWwBABgAyAAAAAAAAAAJAAAAAAAAAEAAAAAAAAAAUEsGBiwAAAAAAAAALQAtAAAAAAAAAAAAAgAAAAAAAAACAAAAAAAAAJgAAAAAAAAAggAAAAAAAABQSwYHAAAAABoBAAAAAAAAAQAAAFBLBQYAAAAAAgACAJgAAACCAAAAAAA='

/** A zip of one part with that part so many times in the list at its end. */
function listing(file: Uint8Array, times: number): Uint8Array {
  const list = new DataView(file.buffer, file.byteOffset, file.length).getUint32(file.length - 6, true), entry = file.slice(list, -22)
  const all = new Uint8Array(list + entry.length * times + 22)
  all.set(file.subarray(0, list))
  for (let n = 0; n < times; n++) all.set(entry, list + n * entry.length)
  all.set(file.subarray(-22), all.length - 22)
  new DataView(all.buffer).setUint16(all.length - 14, times, true)
  return all
}

describe('unzipped', () => {
  it('gives the parts that somebody asks for, and no others', () => {
    const file = zipSync({ 'a.xml': strToU8('a'), 'b.png': strToU8('b') })
    expect(unzipped(file, (path) => path.endsWith('.xml'))).toEqual({ 'a.xml': strToU8('a') })
  })

  it('reads a zip that has room for more than 4 GB, one with a remark at its end, and a part that is not packed', () => {
    expect(unzipped(Uint8Array.from(atob(LARGE), (c) => c.charCodeAt(0)), isAny)).toEqual({ 'a.xml': strToU8('one '.repeat(50)), '字.xml': strToU8('two '.repeat(50)) })
    const file = zipSync({ 'a.xml': [strToU8('as it is'), { level: 0 }] })
    expect(unzipped(Uint8Array.from([...file, ...strToU8('a remark')]), isAny)).toEqual({ 'a.xml': strToU8('as it is') })
  })

  it('says that a part is damaged when it is longer or shorter than the list says, and does not give a piece of it', () => {
    const text = strToU8('word '.repeat(40_000))
    const saying = (size: number) => {
      const file = zipSync({ 'a.xml': text })
      const view = new DataView(file.buffer, file.byteOffset, file.length)
      view.setUint32(view.getUint32(file.length - 6, true) + 24, size, true)
      return file
    }
    expect(unzipped(saying(text.length), isAny)['a.xml']).toEqual(text)
    for (const size of [0, 1000, text.length - 1, text.length + 1]) expect(() => unzipped(saying(size), isAny), String(size)).toThrow(damaged)
  })

  it('says of a broken file that it is damaged, and does not unpack one that says it is larger than any document', () => {
    const file = zipSync({ 'a.xml': new Uint8Array(2_000_000) })
    for (const broken of [file.subarray(0, 30), new Uint8Array(100_000)]) expect(() => unzipped(broken, isAny)).toThrow(damaged)
    const large = listing(file, 1000)
    expect(() => unzipped(large, isAny)).toThrow(tooLong)
    expect(unzipped(large, () => false)).toEqual({})
  })

  it('unpacks a small file to some megabytes, and not to as many as a large one may have', () => {
    const file = zipSync({ 'a.xml': new Uint8Array(2_000_000) })
    expect(unzipped(listing(file, 20), isAny)['a.xml']).toHaveLength(2_000_000)
    expect(() => unzipped(listing(file, 30), isAny)).toThrow(tooLong)
  })
})
