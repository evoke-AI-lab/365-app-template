import { describe, expect, it } from 'vitest'
import { compound, fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { readOldOffice } from './old-office'

const read = (file: Uint8Array) => readOldOffice(file).sections
const damaged = expect.objectContaining({ why: 'damaged' })

const u32 = (...values: number[]) => values.flatMap((v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24])
const record = (kind: number, data: number[], number = 0, isFolder = false) => [(isFolder ? 0xf : 0) | ((number & 0xf) << 4), number >> 4, kind & 0xff, kind >> 8, ...u32(data.length), ...data]
const folder = (kind: number, data: number[], number = 0) => record(kind, data, number, true)
const text = (s: string) => record(0x0fa8, [...s].map((c) => c.charCodeAt(0)))
const slide = (...inside: number[][]) => folder(0x03ee, [...record(0x03ef, u32(0, 0, 0, 0, 0, 0)), ...folder(0x040c, inside.flat())])

/** A file that was saved again and again: `edits` are the parts that each time were new, by their numbers. Part 1 is the document. */
function saved(...edits: Record<number, number[]>[]) {
  const file: number[] = []
  let last = 0
  for (const parts of edits) {
    const places = Object.entries(parts).map(([number, part]) => {
      const at = file.length
      file.push(...part)
      return u32((1 << 20) | Number(number), at)
    })
    const list = file.length
    file.push(...record(0x1772, places.flat()))
    const edit = file.length
    file.push(...record(0x0ff5, u32(0, 0, last, list, 1, 0, 0)))
    last = edit
  }
  return { file, last }
}
const presentation = ({ file, last }: { file: number[]; last: number }, mark = 0xe391c05f) =>
  compound({ 'PowerPoint Document': Uint8Array.from(file), 'Current User': Uint8Array.from([...record(0x0ff6, [...u32(20, mark, last)])]) })
/** The document, with a slide for each number and the texts that are kept beside it. */
const document = (...slides: [part: number, ...texts: string[]][]) =>
  folder(0x03e8, folder(0x0ff0, slides.flatMap(([part, ...texts]) => [...record(0x03f3, u32(part, 0, 0, 255 + part, 0)), ...texts.flatMap(text)])))

describe('an old PowerPoint file', () => {
  it('that PowerPoint or LibreOffice wrote gives its slides in the order of the show, with the speaker\'s notes', () => {
    for (const name of ['lesson-powerpoint.ppt', 'lesson-libreoffice.ppt']) {
      expect(read(fixture(name)), name).toEqual([
        { name: 'slide 1 of 3', contents: [{ text: '水的循環 The water cycle\n蒸發 Evaporation\n凝結 Condensation' }, { text: "Speaker's notes: 問學生：雨從哪裏來？ Ask where rain comes from." }] },
        { name: 'slide 2 of 3', contents: [{ text: 'Rain gauges\nRead at 9 a.m.\nWrite it down\n一個自由文字框 A loose box' }] },
        { name: 'slide 3 of 3', contents: [{ text: '總結 Summary\n水不會消失 Water never disappears' }, { text: "Speaker's notes: Collect the worksheets 收回工作紙" }] },
      ])
    }
  })

  it('that was saved several times is as it was the last time', () => {
    const file = presentation(saved(
      { 1: document([2], [3]), 2: slide(text('First')), 3: slide(text('Second, as it was')) },
      { 1: document([3], [2]), 3: slide(text('Second, as it is')) },
    ))
    expect(read(file)).toEqual([
      { name: 'slide 1 of 2', contents: [{ text: 'Second, as it is' }] },
      { name: 'slide 2 of 2', contents: [{ text: 'First' }] },
    ])
  })

  it('has a text that is kept in the list of slides where the slide names it, and not the star for the number of the page', () => {
    const kept = (n: number) => record(0x0f9e, u32(n))
    const file = presentation(saved({ 1: document([2, 'Title', 'One\rTwo']), 2: slide(kept(1), text('*'), text('loose'), kept(0)) }))
    expect(read(file)).toEqual([{ name: 'slide 1 of 1', contents: [{ text: 'One\nTwo\nloose\nTitle' }] }])
  })

  it('that names one long text of its list a thousand times is too long, before all of it is written down', () => {
    const kept = record(0x0f9e, u32(0))
    const file = presentation(saved({ 1: document([2, 'x'.repeat(60_000)]), 2: slide(...Array<number[]>(1000).fill(kept)) }))
    expect(() => read(file)).toThrow(expect.objectContaining({ why: 'tooLong' }))
  })

  it('that somebody locked says so', () => {
    expect(() => read(presentation(saved({ 1: document() }), 0xf3d1c4df))).toThrow(expect.objectContaining({ why: 'password' }))
  })

  it('that is broken says so: edits that go round, and slides that are not there', () => {
    const { file, last } = saved({ 1: document([2]), 2: slide(text('First')) })
    expect(read(presentation({ file, last }))).toHaveLength(1)
    const round = [...file]
    round.splice(last + 16, 4, ...u32(last))
    expect(() => read(presentation({ file: round, last }))).toThrow(damaged)
    expect(() => read(presentation(saved({ 1: document([7]) })))).toThrow(damaged)
    expect(() => read(compound({ 'PowerPoint Document': Uint8Array.from(file) }))).toThrow(damaged)
    expect(readBroken(fixture('lesson-powerpoint.ppt'), read)).toContain('damaged')
  })
})
