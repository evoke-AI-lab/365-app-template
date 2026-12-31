import { describe, expect, it } from 'vitest'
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
  return { main, table, file: () => compound({ WordDocument: main, '0Table': table }) }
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

  it('that somebody locked says so, and so does one from before 1997, which is laid out in another way', () => {
    expect(() => read(word([['secret', true]], 0x0100).file())).toThrow(expect.objectContaining({ why: 'password' }))
    const older = word([['old', true]])
    older.main[0] = 0xdc
    for (const { file } of [older, word([['old', true]], 0, 0x65)]) expect(() => read(file())).toThrow(expect.objectContaining({ why: 'unsupported' }))
  })

  it('that is broken says so: a piece that lies past the end, or that is longer than the file', () => {
    const away = word([['text', true]]), long = word([['text', true]])
    new DataView(away.table.buffer).setUint32(5 + 8 + 2, 0x7ffffff0, true)
    new DataView(long.table.buffer).setUint32(5 + 4, 0xfffffff0, true)
    for (const { file } of [away, long]) expect(() => read(file())).toThrow(expect.objectContaining({ why: 'damaged' }))
    expect(readBroken(fixture('letter-word.doc'), read)).toContain('damaged')
  })
})
