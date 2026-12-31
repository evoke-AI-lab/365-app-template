import { describe, expect, it } from 'vitest'
import { openCompound } from './compound'
import { compound } from './fixtures'

const filled = (length: number, start = 0) => Uint8Array.from({ length }, (_, n) => (n * 7 + start) % 251)
const read = (file: Uint8Array, name: string) => {
  const stream = openCompound(file)(name)
  return stream && [...stream.part(0, stream.length)]
}
const damaged = expect.objectContaining({ why: 'damaged' })
/** The head of the table: what comes after sector `n`. */
const next = (file: Uint8Array, n: number, value: number) => new DataView(file.buffer).setUint32(512 + n * 4, value, true)

describe('openCompound', () => {
  it('gives each stream whole, by its name, from small and from large sectors', () => {
    for (const size of [512, 4096] as const) {
      const file = compound({ First: filled(5000), Second: filled(20, 3), Empty: filled(0) }, size)
      expect(read(file, 'First')).toEqual([...filled(5000)])
      expect(read(file, 'SECOND')).toEqual([...filled(20, 3)])
      expect(read(file, 'Empty')).toEqual([])
      expect(read(file, 'Third')).toBeUndefined()
    }
  })

  it('finds what lies at the end of a file that is so large that the header has no room for its table', () => {
    const file = compound({ Large: new Uint8Array(8_000_000), Last: filled(3000) })
    expect(new DataView(file.buffer).getUint32(0x48, true)).toBeGreaterThan(0)
    expect(read(file, 'Last')).toEqual([...filled(3000)])
  })

  it('leaves out what lies in a folder: a workbook within a document is not the document', () => {
    const file = compound({ Folder: filled(0), Workbook: filled(600), WordDocument: filled(600, 9) })
    const entry = (n: number) => 512 * 2 + n * 128, view = new DataView(file.buffer)
    file[entry(1) + 66] = 1 // the first one is a folder now, the second lies in it, and the third beside it
    view.setUint32(entry(1) + 76, 2, true)
    view.setUint32(entry(1) + 72, 3, true)
    view.setUint32(entry(2) + 72, 0xffffffff, true)
    expect(read(file, 'Workbook')).toBeUndefined()
    expect(read(file, 'WordDocument')).toEqual([...filled(600, 9)])
  })

  it('says that a file is damaged when a stream goes round, leaves the file, or is longer than it', () => {
    const round = compound({ One: filled(2000) }), away = round.slice(), long = round.slice()
    next(round, 3, 2)
    expect(() => read(round, 'One')).toThrow(damaged)
    next(away, 3, 5000)
    expect(() => read(away, 'One')).toThrow(damaged)
    new DataView(long.buffer).setUint32(512 * 2 + 128 + 120, 1_000_000_000, true)
    expect(() => read(long, 'One')).toThrow(damaged)
    expect(() => read(round.slice(0, 700), 'One')).toThrow(damaged)
  })
})
