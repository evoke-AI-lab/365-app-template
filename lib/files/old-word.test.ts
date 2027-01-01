import { describe, expect, it, vi } from 'vitest'
import { Bytes } from './bytes'
import { compound, fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { readOldOffice } from './old-office'

const read = (file: Uint8Array) => readOldOffice(file).sections
const LETTER = [
  '# 校外學習日 Field trip',
  '各位家長：學校將於二零二七年一月舉行校外學習日。Dear parents, we are going to the wetland park.',
  '## 安排 Arrangements',
  '項目 Item\t\t時間 Time\t',
  '集合 Meet\t操場 Playground\t08:30\t',
  '回程 Return\t\t\t',
  '詳情見 學校網頁 school page。',
  'Bring water\tand a hat – “sunny”.',
  '費用 Cost: 50元',
  'The end 完',
].join('\n')

/** The smallest file whose text is these pieces, each in bytes or in UTF-16. */
function word(pieces: [text: string, isNarrow: boolean][], flags = 0, version = 0xc1) {
  const main = new Uint8Array(4096), table = new Uint8Array(4096)
  const view = new DataView(main.buffer), list = new DataView(table.buffer)
  view.setUint16(0, 0xa5ec, true)
  view.setUint16(2, version, true)
  view.setUint16(0x0a, flags, true)
  view.setUint32(0x9a + 33 * 8 + 4, 5 + 4 + pieces.length * 12, true)
  table[0] = 2
  list.setUint32(1, 4 + pieces.length * 12, true)
  let at = 1024, count = 0
  for (const [n, [text, isNarrow]] of pieces.entries()) {
    for (const [i, c] of [...text].entries()) {
      if (isNarrow) main[at + i] = c.charCodeAt(0)
      else view.setUint16(at + i * 2, c.charCodeAt(0), true)
    }
    list.setUint32(5 + (n + 1) * 4, (count += text.length), true)
    list.setUint32(5 + (pieces.length + 1) * 4 + n * 8 + 2, isNarrow ? (at * 2) | 0x40000000 : at, true)
    at += text.length * (isNarrow ? 1 : 2)
  }
  view.setUint32(0x4c, count, true)
  return { main, table, file: (more: Record<string, Uint8Array> = {}) => compound({ WordDocument: main, '0Table': table, ...more }) }
}

/** The list of what is said about characters, or of what is said about paragraphs. */
const CHARACTERS = 12, PARAGRAPHS = 13

/**
 * Says something about the text of a file of one narrow piece: `runs` are the changes to so many characters after each other. They
 * stand on a page of their own, which the list names `times` times.
 */
function say({ main, table }: ReturnType<typeof word>, list: number, runs: [length: number, ...changes: number[]][], times = 1) {
  const number = list === CHARACTERS ? 6 : 7, step = list === CHARACTERS ? 1 : 13
  const page = new DataView(main.buffer, number * 512, 512), names = new DataView(table.buffer, list === CHARACTERS ? 1024 : 2048)
  let at = 1024, free = 510
  for (const [n, [length, ...changes]] of runs.entries()) {
    const said = list === CHARACTERS ? [changes.length, ...changes] : [0, Math.ceil(changes.length / 2) + 1, 0, 0, ...changes]
    free -= said.length + (said.length % 2)
    for (const [i, byte] of said.entries()) page.setUint8(free + i, byte)
    page.setUint32(n * 4, at, true)
    page.setUint32(n * 4 + 4, (at += length), true)
    page.setUint8((runs.length + 1) * 4 + n * step, free / 2)
  }
  page.setUint8(511, runs.length)
  for (let n = 0; n < times; n++) names.setUint32((times + 1 + n) * 4, number, true)
  const head = new DataView(main.buffer, 0x9a + list * 8)
  head.setUint32(0, names.byteOffset, true)
  head.setUint32(4, 4 + times * 8, true)
}

/** Puts `changes` before the pieces, as a file has them that was saved in a hurry, and `about` into what is said of the pieces from the second up to `end`. */
function hurry({ main, table }: ReturnType<typeof word>, about: number, end: number, ...changes: number[][]) {
  const list = new DataView(table.buffer), size = list.getUint32(1, true), count = (size - 4) / 12
  for (let n = 1; n < end; n++) list.setUint16(5 + (count + 1) * 4 + n * 8 + 6, about, true)
  const before = changes.flatMap((bytes) => [1, bytes.length % 256, Math.floor(bytes.length / 256), ...bytes])
  table.set([...before, ...table.subarray(0, 5 + size)])
  new DataView(main.buffer).setUint32(0x9a + 33 * 8 + 4, before.length + 5 + size, true)
}

describe('an old Word file', () => {
  it('that Word or LibreOffice wrote gives its headings, paragraphs and tables, and what stands beside them, without what was deleted', () => {
    for (const name of ['letter-word.doc', 'letter-libreoffice.doc']) {
      expect(read(fixture(name)), name).toEqual([
        { name: '', contents: [{ text: LETTER }] },
        { name: 'text boxes', contents: [{ text: '記住帶水！ Remember!' }] },
        { name: 'headers and footers', contents: [{ text: '中一級 Form 1\nPage 1' }] },
        { name: 'footnotes', contents: [{ text: '天水圍，近輕鐵站。Near the light rail.' }] },
        { name: 'comments', contents: [{ text: '請核對金額 Check the amount' }] },
      ])
    }
  })

  it('that a Mac wrote by itself is read as well', () => {
    expect(read(fixture('note-textutil.doc'))).toEqual([{
      name: '',
      contents: [{ text: '實驗紀錄 Lab note\n水在攝氏一百度沸騰。Water boils at 100 °C – “at sea level”.\n時間 Time\t溫度 °C\t\n0 min\t25\t\n5 min\t\t\nCafé naïve 😀 完' }],
    }])
  })

  it('has its text in pieces of two kinds, and shows what a field says and not how it is made', () => {
    const { file } = word([['Page \x13 PAGE \x13 IF\x14x\x15 \x147\x15, ', true], ['第\x13HYPERLINK\x15一課\r', false], ['caf\xe9\x1edu \x93coin\x94\r', true]])
    expect(read(file())).toEqual([{ name: '', contents: [{ text: 'Page 7, 第一課\ncafé-du “coin”' }] }])
  })

  it('has a word that stands under its pinyin, which Word keeps as a formula without a result', () => {
    const { file } = word([['學\x13 EQ \\* jc2 \\* "Font:Arial" \\* hps11 \\o\\ad(\\s\\up 10(xí),習)\x15\x13 EQ \\f(1,2)\x15。\r', false]])
    expect(read(file())).toEqual([{ name: '', contents: [{ text: '學習。' }] }])
  })

  it('reads each page once, and what a table says elsewhere too, or a small file would be read for an hour', () => {
    const table = () => word([['a\x07b\x07\x07', true]])
    const inTable = [0x16, 0x24, 1], rowEnd = [0x17, 0x24, 1], elsewhere = (place: number) => [0x46, 0x66, place, 0, 0, 0]
    const good = table()
    say(good, PARAGRAPHS, [[2, ...inTable], [2, ...inTable], [1, ...elsewhere(2)]])
    expect(read(good.file({ Data: Uint8Array.from([9, 9, 6, 0, ...inTable, ...rowEnd]) }))).toEqual([{ name: '', contents: [{ text: 'a\tb' }] }])

    const twice = table()
    say(twice, PARAGRAPHS, [[5, ...inTable]], 2)
    expect(() => read(twice.file())).toThrow(expect.objectContaining({ why: 'damaged' }))
    // Two places of 150 bytes in a stream of 200. One of them alone can be.
    const Data = Uint8Array.from({ length: 200 }, (_, n) => (n === 0 || n === 2 ? 150 : 0))
    const same = table(), onEachOther = table()
    say(same, PARAGRAPHS, [[2, ...elsewhere(2)], [3, ...elsewhere(2)]])
    say(onEachOther, PARAGRAPHS, [[2, ...elsewhere(0)], [3, ...elsewhere(2)]])
    expect(read(same.file({ Data }))).toHaveLength(1)
    expect(() => read(onEachOther.file({ Data }))).toThrow(expect.objectContaining({ why: 'damaged' }))
  })

  it('has the letter for a symbol, also where somebody only changed the font, and a mark for one that no letter stands for', () => {
    const made = word([['7 (, aW, (, (.', true]])
    const names = ['Arial', 'Symbol', 'Webdings'].map((name) => [39 + name.length * 2 + 2, ...Array<number>(39).fill(0), ...[...name].flatMap((c) => [c.charCodeAt(0), 0]), 0, 0]).flat()
    made.table.set([3, 0, 0, 0, ...names], 3072)
    const head = new DataView(made.main.buffer, 0x9a + 15 * 8)
    head.setUint32(0, 3072, true)
    head.setUint32(4, 4 + names.length, true)
    const symbol = (font: number, number: number) => [0x09, 0x6a, font, 0, number, 0xf0], font = (number: number) => [0x4f, 0x4a, number, 0]
    say(made, CHARACTERS, [[2, ...font(0)], [1, ...symbol(1, 0x57)], [2], [2, ...font(1)], [2], [1, ...symbol(0, 0x57)], [2], [1, ...symbol(2, 0x57)], [1]])
    expect(read(made.file())).toEqual([{ name: '', contents: [{ text: '7 Ω, αΩ, \ufffd, \ufffd.' }] }])
  })

  it('that was saved in a hurry has no text that was deleted or hidden as a whole piece', () => {
    const given = (about: number, ...changes: number[][]) => {
      const made = word([['7 x 8 = ?', true], [' Answer: 56', true], [' End', true]])
      hurry(made, about, 2, ...changes)
      return (read(made.file())[0].contents[0] as { text: string }).text
    }
    const deleted = [0x00, 0x08, 1], hidden = [0x3c, 0x08, 1], bold = [0x35, 0x08, 1]
    for (const gone of [given((0x41 << 1) | 0x100), given((0x5c << 1) | 0x100), given(1, deleted), given(3, bold, hidden)]) expect(gone).toBe('7 x 8 = ? End')
    for (const there of [given(0), given(0x41 << 1), given(1, bold, deleted), given(5, deleted)]) expect(there).toBe('7 x 8 = ? Answer: 56 End')
  })

  it('has the changes for whole pieces read once, however many pieces name the same, or a megabyte of them would take half a minute', () => {
    const made = word(Array.from({ length: 200 }, (_, n) => [String(n % 10), true]))
    hurry(made, 1, 200, [...Array.from({ length: 200 }, () => [0x35, 0x08, 1]).flat(), 0x3c, 0x08, 1])
    const parts = vi.spyOn(Bytes.prototype, 'within') // one for each change that is read
    const sections = read(made.file()), times = parts.mock.calls.length
    parts.mockRestore()
    expect(sections).toEqual([{ name: '', contents: [{ text: '0' }] }])
    expect(times).toBeLessThan(1000)
  })

  it('that somebody locked says so, and so does one from before 1997, which is laid out in another way', () => {
    expect(() => read(word([['secret', true]], 0x0100).file())).toThrow(expect.objectContaining({ why: 'password' }))
    const older = word([['old', true]])
    older.main[0] = 0xdc
    for (const { file } of [older, word([['old', true]], 0, 0x65)]) expect(() => read(file())).toThrow(expect.objectContaining({ why: 'oldOffice' }))
  })

  it('that is broken says so: a piece that lies past the end, or that is longer than the file', () => {
    const away = word([['text', true]]), long = word([['text', true]])
    new DataView(away.table.buffer).setUint32(5 + 8 + 2, 0x7ffffff0, true)
    new DataView(long.table.buffer).setUint32(5 + 4, 0xfffffff0, true)
    for (const { file } of [away, long]) expect(() => read(file())).toThrow(expect.objectContaining({ why: 'damaged' }))
    expect(readBroken(fixture('letter-word.doc'), read)).toContain('damaged')
  })
})
