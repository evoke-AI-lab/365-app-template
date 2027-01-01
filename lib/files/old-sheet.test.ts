import { describe, expect, it, vi } from 'vitest'
import { compound, fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { shownBy } from './number-format'
import { readOldOffice } from './old-office'

// The real one, which counts how often it is asked.
vi.mock('./number-format', async (importOriginal) => {
  const real = await importOriginal<typeof import('./number-format')>()
  return { ...real, shownBy: vi.fn(real.shownBy) }
})

const read = (file: Uint8Array) => readOldOffice(file).sections
const textOf = (file: Uint8Array) => read(file).map(({ name, contents }) => [name, ...contents.map((c) => ('text' in c ? c.text.split('\n') : []))])

const u16 = (...values: number[]) => values.flatMap((v) => [v & 0xff, (v >> 8) & 0xff])
const u32 = (...values: number[]) => values.flatMap((v) => u16(v, v >>> 16))
const f64 = (value: number) => [...new Uint8Array(new Float64Array([value]).buffer)]
const narrow = (text: string) => [...text].map((c) => c.charCodeAt(0))
const wide = (text: string) => text.split('').flatMap((c) => u16(c.charCodeAt(0)))
const record = (kind: number, ...data: number[]) => [...u16(kind, data.length), ...data]
const END = record(0x0a)

/** The smallest workbook of one sheet: what is said for all sheets, and the cells. `name` comes with its length and marks, and `after` stands behind all. */
function book(all: number[], cells: number[], { version = 0x0600, name = [2, 0, ...narrow('S1')], kind = 0, after = [] as number[] } = {}) {
  const begin = record(0x0809, ...u16(version, 5, 0, 0))
  const sheet = (at: number) => record(0x0085, ...u32(at), 0, kind, ...name)
  const before = [...begin, ...all]
  const at = before.length + sheet(0).length + END.length
  return compound({ [version === 0x0600 ? 'Workbook' : 'Book']: Uint8Array.from([...before, ...sheet(at), ...END, ...record(0x0809, ...u16(version, 0x10, 0, 0)), ...cells, ...END, ...after]) })
}

describe('an old Excel file', () => {
  it('that Excel or LibreOffice wrote gives the same tables as a new one, with dates, results of formulas and a hidden sheet', () => {
    for (const name of ['marks-excel.xls', 'marks-libreoffice.xls']) {
      const [marks, questions, hidden, ...rest] = textOf(fixture(name))
      expect(marks, name).toEqual(['sheet "1A 分數"', [
        '\tA\tB\tC\tD\tE\tF\tG',
        '1\t姓名 Name\t測驗 Test\t總分 Total\t日期 Date\t時間 Time\t比率 Rate\t及格 Pass',
        '2\t學生甲\t61.5\t71.5\t2026-12-31\t09:05\t7%\tTRUE',
        '3\tPupil B\t0.1\t0.3\t2027-01-02\t\t\tFALSE',
        '7\t學生甲!\t12345678\t#DIV/0!\t-3\t-3\t1.25',
      ]])
      // More text than fits into one record, so one of these goes on in the next.
      const chinese = (n: number) => `第${n}題：試以完整句子說明濕地對候鳥的重要性，並舉出兩個例子，每個例子不少於二十字。`.repeat(2)
      const english = (n: number) => `Question ${n}: explain in full sentences why wetlands matter to migrating birds, with two examples of at least twenty words each.`
      expect(questions, name).toEqual(['sheet "Questions"', ['\tA\tB', ...Array.from({ length: 60 }, (_, n) => `${n + 1}\t${n + 1}\t${n % 2 ? chinese(n) : english(n)}`)]])
      expect([hidden, rest], name).toEqual([['sheet "Hidden"', ['\tA', '1\thidden sheet 隱藏']], []])
    }
  })

  it('has a text whole that goes on in the next record, there in another kind of characters, and skips its fonts and sounds', () => {
    const first = [...u32(3, 3), ...u16(6), 8 + 4, ...u16(1), ...u32(4), ...narrow('ab')]
    const second = [1, ...wide('中文')], third = [0, ...narrow('cd'), 9, 9, 9, 9, 7, 7]
    const strings = [...record(0xfc, ...first), ...record(0x3c, ...second), ...record(0x3c, ...third), ...record(0x3c, 7, 7, ...u16(2), 0, ...narrow('ok'), ...u16(0), 0)]
    const cell = (row: number, n: number) => record(0xfd, ...u16(row, 0, 0), ...u32(n))
    expect(textOf(book(strings, [...cell(0, 0), ...cell(1, 1), ...cell(2, 2), ...cell(3, 99)]))).toEqual([['sheet "S1"', ['\tA', '1\tab中文cd', '2\tok']]])
  })

  it('has a character of two halves whole that is cut between two records', () => {
    const face = wide('😀')
    const strings = [...record(0xfc, ...u32(1, 1), ...u16(5), 1, ...wide('A'), ...face.slice(0, 2)), ...record(0x3c, 1, ...face.slice(2), ...wide('中文'))]
    expect(textOf(book(strings, record(0xfd, ...u16(0, 0, 0), ...u32(0))))).toEqual([['sheet "S1"', ['\tA', '1\tA😀中文']]])
  })

  it('may have anything behind the end of its last sheet, and has no sheet that is a program of Excel 4', () => {
    const cells = record(0x0203, ...u16(0, 0, 0), ...f64(1))
    expect(textOf(book([], cells, { after: [1, 2, 0xff, 0xff, 5, 6] }))).toEqual([['sheet "S1"', ['\tA', '1\t1']]])
    expect(textOf(book([], cells, { kind: 1 }))).toEqual([])
  })

  it('has a text whose end comes after a hundred thousand records with nothing in them, and takes none of them off the list, which moves all others', () => {
    const strings = [...record(0xfc, ...u32(1, 1), ...u16(2), 0, ...narrow('a')), ...Array<number[]>(100_000).fill(record(0x3c)).flat(), ...record(0x3c, 0, ...narrow('b'))]
    const file = book(strings, record(0xfd, ...u16(0, 0, 0), ...u32(0)))
    const shift = vi.spyOn(Array.prototype, 'shift')
    const text = textOf(file)
    const moves = shift.mock.calls.length
    shift.mockRestore()
    expect(text).toEqual([['sheet "S1"', ['\tA', '1\tab']]])
    expect(moves).toBe(0)
  })

  it('has numbers as they are shown, however they are written, and none of a chart that lies on the sheet', () => {
    const format = (code: string) => record(0x041e, ...u16(164, code.length), 0, ...narrow(code))
    const style = (id: number) => record(0xe0, ...u16(0, id), ...Array(16).fill(0))
    const all = [...record(0x22, ...u16(1)), ...format('mmmm'), ...style(0), ...style(14), ...style(164), ...style(10)]
    const cells = [
      ...record(0x027e, ...u16(0, 0, 0), ...u32((-7 << 2) | 2)), ...record(0x027e, ...u16(0, 1, 0), ...u32((12345 << 2) | 3)),
      ...record(0x00bd, ...u16(0, 2), ...u16(0), ...u32(0x3ff00000), ...u16(1), ...u32((366 << 2) | 2), ...u16(3)),
      ...record(0x0809, ...u16(0x0600, 0x20, 0, 0)), ...record(0x0203, ...u16(5, 5, 0), ...f64(99)), ...END,
      ...record(0x0203, ...u16(1, 0, 2), ...f64(31)), ...record(0x0203, ...u16(1, 1, 3), ...f64(0.125)),
      ...record(0x0006, ...u16(1, 2, 0), 1, 0, 1, 0, 0, 0, 0xff, 0xff, ...Array(8).fill(0)), ...record(0x0205, ...u16(1, 3, 0), 0x2a, 1),
    ]
    expect(textOf(book(all, cells))).toEqual([['sheet "S1"', ['\tA\tB\tC\tD', '1\t-7\t123.45\t1\t1905-01-01', '2\tFebruary\t12.5%\tTRUE\t#N/A']]])
  })

  it('has what the boxes on a sheet say after its cells, and then the remarks beside these, each once and with the name of its cell', () => {
    const box = (kind: number, number: number, text: string) => [
      ...record(0x5d, ...u16(0x15, 0x12, kind, number)), ...record(0x01b6, ...u16(0, 0, 0, 0, 0, text.length, 16, 0, 0)), ...record(0x3c, 0, ...narrow(text)), ...record(0x3c, ...Array(16).fill(0)),
    ]
    const note = (row: number, column: number, number: number) => record(0x1c, ...u16(row, column, 0, number, 2), 0, ...narrow('Me'), 0)
    const cells = [
      ...record(0x0203, ...u16(0, 0, 0), ...f64(1)), ...box(6, 1, 'Hand in\nby Friday'), ...box(25, 2, 'Me:\na remark'), ...box(25, 3, 'of no cell'), ...box(2, 4, ''),
      ...note(4, 27, 2), ...note(5, 27, 2), ...note(6, 0, 9),
    ]
    expect(textOf(book([], cells))).toEqual([['sheet "S1"', ['\tA', '1\t1'], ['Hand in', 'by Friday'], ['Comments on cells:', 'AB5: Me: a remark']]])
  })

  it('says that it has left out a unit when a cell has one beside its number, and not for a format that no cell has', () => {
    const format = record(0x041e, ...u16(164, 7), 0, ...narrow('"HK$"0 '))
    const styles = [...record(0xe0, ...u16(0, 0)), ...record(0xe0, ...u16(0, 164))]
    const unread = (style: number) => [...(readOldOffice(book([...format, ...styles], record(0x0203, ...u16(0, 0, style), ...f64(1)))).unread ?? [])]
    expect([unread(0), unread(1)]).toEqual([[], ['units']])
  })

  it('has a number format looked at when a cell has it, once for all of its cells, and never when none has', () => {
    const all = Array.from({ length: 300 }, (_, n) => [...record(0x041e, ...u16(164 + n, 4), 0, ...narrow('yyyy')), ...record(0xe0, ...u16(0, 164 + n))]).flat()
    const cells = [0, 1, 2].flatMap((row) => record(0x0203, ...u16(row, 0, 7), ...f64(46_387)))
    vi.mocked(shownBy).mockClear()
    expect(textOf(book(all, cells))).toEqual([['sheet "S1"', ['\tA', '1\t2026', '2\t2026', '3\t2026']]])
    expect(shownBy).toHaveBeenCalledTimes(1)
  })

  it('is read without the container too, and is too old when it is of Excel 4 in either', () => {
    const begin = (kind: number, version: number) => record(kind, ...u16(version, 5, 0, 0)), number = record(0x0203, ...u16(0, 0, 0), ...f64(1))
    const sheet = (at: number) => record(0x0085, ...u32(at), 0, 0, 2, 0, ...narrow('S1'))
    const at = begin(0x0809, 0x0600).length + sheet(0).length + END.length
    const bare = Uint8Array.from([...begin(0x0809, 0x0600), ...sheet(at), ...END, ...begin(0x0809, 0x0600), ...number, ...END])
    expect(textOf(bare)).toEqual([['sheet "S1"', ['\tA', '1\t1']]])
    for (const old of [begin(0x0409, 0), begin(0x0809, 0x0400)]) {
      expect(() => read(compound({ Workbook: Uint8Array.from([...old, ...number, ...END]) }))).toThrow(expect.objectContaining({ why: 'oldOffice' }))
    }
  })

  it('of Excel 5 has a long remark whole, which goes on in another record', () => {
    const note = (row: number, text: string) => record(0x1c, ...u16(row, 1, text.length), ...narrow(text))
    expect(textOf(book([], [...note(2, 'one '), ...note(0xffff, 'remark')], { version: 0x0500, name: [2, ...narrow('S1')] }))).toEqual([['sheet "S1"', ['Comments on cells:', 'B3: one remark']]])
  })

  it('of Excel 5 is read in the code page that it names', () => {
    const big5 = [0xa4, 0xc0, 0xbc, 0xc6] // 分數
    const file = book(record(0x42, ...u16(950)), record(0x0204, ...u16(0, 0, 0), ...u16(4), ...big5), { version: 0x0500, name: [4, ...big5] })
    expect(textOf(file)).toEqual([['sheet "分數"', ['\tA', '1\t分數']]])
  })

  it('is too long when each of its rows has one cell far to the right, and so sixty thousand empty ones', () => {
    const cells = Array.from({ length: 900 }, (_, row) => record(0x0203, ...u16(row, 60_000, 0), ...f64(1))).flat()
    expect(() => read(book([], cells))).toThrow(expect.objectContaining({ why: 'tooLong' }))
  })

  it('that somebody locked, or that is broken, says so', () => {
    expect(() => read(book(record(0x2f, ...u16(1, 1)), []))).toThrow(expect.objectContaining({ why: 'password' }))
    const damaged = expect.objectContaining({ why: 'damaged' })
    expect(() => read(book(record(0xfc, ...u32(9, 9), ...u16(5000), 0, 1, 2), []))).toThrow(damaged)
    expect(() => read(book([], u16(0x0203, 60_000)))).toThrow(damaged)
    expect(readBroken(fixture('marks-excel.xls'), read)).toContain('damaged')
  })
})
