import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { block, framed, iwork, joined, little, varint, type Fields, type Objects } from './fixtures/iwa'
import { readIwork } from './iwork'

/** A `.key` file, which is a zip. Git leaves out what is called `.key`, because a private key often is. */
const KEYNOTE = 'lesson-keynote.zip'
const why = (reason: string) => expect.objectContaining({ why: reason })
const sectionsOf = (objects: Objects) => readIwork(iwork(objects)).sections

/** Objects as Pages, Keynote and Numbers have them. */
const to = (id: number) => ({ 1: id })
const text = (id: number, words: string, more: Fields = {}): Objects[number] => [id, 2001, { 3: words, ...more }]
const box = (id: number, textId: number): Objects[number] => [id, 2011, { 1: { 1: {} }, 4: to(textId) }]
/** From which character on which object holds. */
const runs = (...at: [character: number, id?: number][]): Fields => ({ 1: at.map(([character, id]): Fields => (id ? { 1: character, 2: to(id) } : { 1: character })) })
const f64 = (number: number) => new Uint8Array(Float64Array.of(number).buffer)

/** A table with the texts, formats and cells of its rows. `cells` are in the way of before 2019 when `isOld`. */
function table(id: number, name: string, columns: number, rows: (Uint8Array | null)[][], { strings = [], formats = [], isOld = false }: { strings?: string[]; formats?: Fields[]; isOld?: boolean }): Objects {
  const rowInfos = rows.map((cells, n): Fields => {
    let at = 0
    const places = cells.map((cell) => (cell ? little((at += cell.length) - cell.length, 2) : little(0xffff, 2)))
    const all = joined(cells.flatMap((cell) => cell ?? []))
    return isOld ? { 1: n, 3: all, 4: joined(places) } : { 1: n, 6: all, 7: joined(places) }
  })
  return [
    [id, 6000, { 1: {}, 2: to(id + 1) }],
    [id + 1, 6001, { 4: { 3: { 1: { 1: 0, 2: to(id + 2) }, 2: 256 }, 4: to(id + 3), [isOld ? 11 : 22]: to(id + 4), 16: to(id + 5) }, 6: rows.length, 7: columns, 8: name }],
    [id + 2, 6002, { 5: rowInfos }],
    [id + 3, 6005, { 1: 1, 3: strings.map((string, n) => ({ 1: n + 1, 3: string })) }],
    [id + 4, 6005, { 1: 2, 3: formats.map((format, n) => ({ 1: n + 1, 6: format })) }],
    [id + 5, 6005, { 1: 7, 3: { 1: 1, 4: to(id + 6) } }],
    [id + 6, 6206, { 2: [{ 1: 1 }, { 1: 5, 5: { 1: 'Food' } }, { 1: 4, 4: { 1: f64(3) } }] }],
  ]
}
const TEXT = 3, NUMBER = 2, DATE = 5, TRUTH = 6, DURATION = 7
const newCell = (kind: number, marks: number, ...values: Uint8Array[]) => joined([Uint8Array.of(5, kind, 0, 0, 0, 0, 0, 0), little(marks, 4), ...values])
const oldCell = (kind: number, marks: number, formats: number, ...values: Uint8Array[]) => joined([Uint8Array.of(4, kind, 0, 0), little(marks, 4), little(formats, 4), ...values])

describe('a Keynote presentation', () => {
  it('that Keynote wrote gives its slides in order, with their tables and the speaker\'s notes, and not the prompts of its theme', () => {
    const { sections, bytes } = readIwork(fixture(KEYNOTE))
    expect(sections).toEqual([
      { name: 'slide 1 of 3', contents: [{ text: '水的循環 The water cycle' }, { text: "Speaker's notes: 問學生：雨從哪裏來？ Ask where rain comes from." }] },
      { name: 'slide 2 of 3', contents: [{ text: [
        'Rain gauges', 'Read at 9 a.m.', 'Write it down',
        '日期 Day\t雨量 Rain (mm)\t', 'Monday\t12.5\t', 'Tuesday\t0\t', 'Share of the year\t7.5%\t', 'Read on\t2026-12-31 09:30\t', 'Price of a gauge\t-1234.5\t', 'Rain for\t01:30:00\t',
        '記得帶雨量計 Bring the gauge',
      ].join('\n') }] },
      { name: 'slide 3 of 3', contents: [{ text: '總結 Summary' }, { text: "Speaker's notes: Collect the worksheets 收回工作紙" }] },
    ])
    expect(bytes).toBeUndefined()
  })

  it('has a slide that lies under another one after it, and what is in a group', () => {
    const slide = (id: number, words: string, ...under: number[]): Objects => [
      [id, 4, { 1: under.map(to), 2: to(id + 1) }], [id + 1, 5, { 7: to(id + 2) }], [id + 2, 3008, { 1: {}, 2: [to(id + 3), to(id + 2)] }], box(id + 3, id + 4), text(id + 4, words),
    ]
    expect(sectionsOf([[1, 1, { 2: to(2) }], [2, 2, { 3: { 2: [to(10), to(30)] } }], ...slide(10, 'one', 20), ...slide(20, 'two'), ...slide(30, 'three')]))
      .toEqual(['one', 'two', 'three'].map((words, n) => ({ name: `slide ${n + 1} of 3`, contents: [{ text: words }] })))
  })
})

describe('a Pages document', () => {
  const document = (...objects: Objects) => sectionsOf([[1, 10_000, { 4: to(2) }], ...objects])

  it('gives its text with the tables where they stand, without what was deleted, and then what stands beside it', () => {
    expect(document(
      text(2, '標題 Title\nold new\u2028line\n\ufffc\nend 😀', { 1: 0, 9: runs([22, 3]), 22: runs([0], [9, 99], [13]) }),
      [3, 2003, { 1: to(10) }], ...table(10, 'T', 2, [[newCell(TEXT, 8, little(1, 4)), null], [null, newCell(TEXT, 8, little(2, 4))]], { strings: ['a', 'b\nc'] }),
      box(40, 41), text(41, 'A box'), text(50, 'Form 1', { 1: 1 }), text(51, 'Form 1', { 1: 1 }), text(52, 'Near the rail.', { 1: 2 }), [60, 3056, { 1: 'Check this' }],
    )).toEqual([
      { name: '', contents: [{ text: '標題 Title\nnew\nline\n\na\t\t\n\tb c\t\n\nend 😀' }] },
      { name: 'text boxes', contents: [{ text: 'A box' }] },
      { name: 'headers and footers', contents: [{ text: 'Form 1' }] },
      { name: 'footnotes', contents: [{ text: 'Near the rail.' }] },
      { name: 'comments', contents: [{ text: 'Check this' }] },
    ])
  })

  it('is too long when a table says a million columns, because each has a tab also where nothing is in it', () => {
    expect(() => document(text(2, 'x'), ...table(10, 'T', 1_000_000, Array<null[]>(99).fill([]), {}))).toThrow(why('tooLong'))
  })

  it('is too long when only its two tables together pass the ceiling, which is one for the whole file', () => {
    const lying = (id: number) => table(id, 'T', 1_000_000, Array<null[]>(26).fill([]), {})
    for (const id of [10, 20]) expect(document(text(2, 'x'), ...lying(id))).toEqual([{ name: '', contents: [{ text: 'x' }] }])
    expect(() => document(text(2, 'x'), ...lying(10), ...lying(20))).toThrow(why('tooLong'))
  }, 20_000) // each table is read, which takes a second

  it('has a text that flows through several boxes once, and the caption of a picture only when it is shown', () => {
    const flowing = (id: number): Objects[number] => [id, 2011, { 1: { 1: {} }, 3: to(12), 4: to(13) }]
    const picture = (id: number, isHidden: number): Objects => [[id, 3005, { 1: { 11: to(id + 1), 13: isHidden } }], [id + 1, 633, { 1: { 1: {}, 4: to(id + 2) } }], text(id + 2, `caption ${isHidden}`)]
    expect(document(flowing(10), flowing(11), [12, 2410, { 1: to(14) }], text(13, ''), text(14, 'It goes on'), ...picture(20, 0), ...picture(30, 1)))
      .toEqual([{ name: 'text boxes', contents: [{ text: 'It goes on\ncaption 0' }] }])
  })
})

describe('a Numbers spreadsheet', () => {
  const spreadsheet = (...sheets: [name: string, objects: Objects][]) => {
    const isLying = ([, type]: Objects[number]) => type === 6000 || type === 2011
    return sectionsOf([
      [1, 1, { 1: sheets.map((_, n) => to(n + 2)) }],
      ...sheets.map(([name, objects], n): Objects[number] => [n + 2, 2, { 1: name, 2: objects.filter(isLying).map(([id]) => to(id)) }]),
      ...sheets.flatMap(([, objects]) => objects),
    ])
  }
  const PERCENT = { 1: 258 }, MENU = { 1: 266, 39: 1 }

  it('gives each table of a sheet by its name, with dates, times, percentages, and numbers that are not rounded', () => {
    // 12.5 as Numbers has it: the digits 125, and the exponent -1 in the last two bytes.
    const decimal = (digits: number, exponent: number, sign = 0) => joined([little(digits, 14), little((exponent + 6176) * 2 + sign * 32_768, 2)])
    const cells = [
      newCell(NUMBER, 0x1, decimal(125, -1)), newCell(NUMBER, 0x2001, decimal(75, -3), little(1, 4)), newCell(NUMBER, 0x1, decimal(12_345, -1, 1)),
      newCell(DATE, 0x4, f64(86_400 * 9495 + 34_200)), newCell(DURATION, 0x2, f64(5400.25)), newCell(TRUTH, 0x2, f64(1)), newCell(8, 0x800, little(1, 4)), newCell(0, 0),
    ]
    expect(spreadsheet(['分數 Marks', [...table(10, 'Rain', 8, [cells, [], [newCell(TEXT, 8, little(1, 4))]], { strings: ['完'], formats: [PERCENT] }), box(40, 41), text(41, 'Note')]], ['Empty', []]))
      .toEqual([{ name: 'sheet "分數 Marks"', contents: [
        { text: 'Table "Rain":\n\tA\tB\tC\tD\tE\tF\tG\n1\t12.5\t7.5%\t-1234.5\t2026-12-31 09:30:00\t01:30:00.25\tTRUE\t#ERROR!\n3\t完' }, { text: 'Note' },
      ] }])
  })

  it('has of a date what its format shows, also when it is a format that somebody made for this file', () => {
    const letters = ['M/d/yy', 'LLLL', 'h:mm a', "EEEE 'day'", 'QQQ y', 'MMMM y', 'yyyy', 'M/d/yy h:mm', 'w', 'h:mm:ss a']
    const formats: Fields[] = [...letters.map((format) => ({ 1: 261, 14: format })), { 1: 272, 41: { 1: 7, 2: 9 } }, { 1: 272, 41: { 1: 8, 2: 9 } }]
    const own: Objects[number] = [90, 222, { 1: [{ 1: 5, 2: 9 }, { 1: 7, 2: 9 }], 2: ['y', 'd'].map((format) => ({ 1: 'Own', 2: 272, 3: { 1: 272, 18: format } })) }]
    const cells = formats.map((_, n) => newCell(DATE, 0xa004, f64(86_400 * 9495 + 34_200), little(9, 4), little(n + 1, 4)))
    const [{ contents }] = spreadsheet(['S', [...table(10, 'T', cells.length, [cells], { formats }), own]])
    expect((contents[0] as { text: string }).text.split('\n')[2].split('\t').slice(1))
      .toEqual(['2026-12-31', 'December', '09:30', 'Thursday', 'Q4 2026', '2026-12', '2026', '2026-12-31 09:30', '2026-12-31', '09:30:00', '31', '2026-12-31 09:30:00'])
  })

  it('says of a pivot table that its totals are missing, and of a file that the units beside its numbers are', () => {
    const MONEY = 10
    const numbers = (kind: number, more: Fields = {}) => {
      const [[id, type, info], ...others] = table(10, 'Sales', 1, [[newCell(kind, 0x2, f64(12.5))]], {})
      const { sections, unread } = readIwork(iwork([[1, 1, { 1: [to(2)] }], [2, 2, { 1: 'S', 2: [to(10)] }], [id, type, { ...info, ...more }], ...others]))
      return [(sections[0].contents[0] as { text: string }).text, ...(unread ?? [])]
    }
    expect(numbers(NUMBER)).toEqual(['Table "Sales":\n\tA\n1\t12.5'])
    expect(numbers(MONEY, { 16: 1 })).toEqual(['Table "Sales" (a pivot table: its totals were not read):\n\tA\n1\t12.5', 'units'])
  })

  it('reads the cells of before 2019, where a menu has the number of its choice', () => {
    const rows = [[
      oldCell(TEXT, 0x14, 0, little(1, 4), little(1, 4)), oldCell(NUMBER, 0x24, 0x48010, little(1, 4), f64(1), little(2, 4)), oldCell(NUMBER, 0x20, 0x48010, f64(2), little(2, 4)),
      oldCell(DATE, 0x40, 0x20018, f64(86_400), little(3, 4)), oldCell(NUMBER, 0x20, 0x80812, f64(0.4), little(1, 4)), oldCell(NUMBER, 0x20, 0, f64(0.1 + 0.2)),
    ]]
    expect(spreadsheet(['S', table(10, 'T', 6, rows, { strings: ['Type'], formats: [PERCENT, MENU, { 1: 261 }], isOld: true })])[0].contents)
      .toEqual([{ text: 'Table "T":\n\tA\tB\tC\tD\tE\tF\n1\tType\tFood\t3\t2001-01-02\t40%\t0.3' }])
  })

  it('stops at a list that has the same part again and again, as often as the part has texts', () => {
    const [info, model, tile] = table(10, 'T', 1, [[newCell(TEXT, 8, little(1, 4))]], {})
    const lists = (times: number): Objects => [[13, 6005, { 4: Array<Fields>(times).fill(to(20)) }], [20, 6011, { 3: Array<Fields>(times).fill({ 1: 1, 3: 'a' }) }]]
    expect(spreadsheet(['S', [info, model, tile, ...lists(1)]])[0].contents).toEqual([{ text: 'Table "T":\n\tA\n1\ta' }])
    expect(() => spreadsheet(['S', [info, model, tile, ...lists(3000)]])).toThrow(why('damaged'))
  })

  it('stops at a table that has its rows from another one', () => {
    const [info, model, ...others] = table(10, 'T', 1, [[newCell(TEXT, 8, little(1, 4))]], { strings: ['a'] })
    expect(() => spreadsheet(['S', [info, model, ...others, [30, 6000, { 2: to(31) }], [31, model[1], model[2]]]])).toThrow(why('damaged'))
  })
})

describe('readIwork', () => {
  const empty: Objects = [[1, 10_000, { 4: to(2) }], text(2, '\u0004')]
  const zip = (...paths: string[]) => zipSync(Object.fromEntries(paths.map((path) => [path, strToU8(path)])))

  it('gives the picture of the first page where there is no text, and the PDF in a file of before 2013', () => {
    const { sections, bytes } = readIwork(iwork(empty, { 'preview.jpg': strToU8('picture'), 'preview-web.jpg': strToU8('small') }))
    expect(sections).toEqual([{ name: 'its first page (others cannot be read)', contents: [{ picture: 'preview.jpg' }] }])
    expect(bytes!('preview.jpg')).toEqual(strToU8('picture'))
    expect(readIwork(zip('index.xml', 'QuickLook/Thumbnail.jpg', 'QuickLook/Preview.pdf'))).toEqual({ sections: [], pdf: strToU8('QuickLook/Preview.pdf') })
  })

  it('says why it cannot read a file: a password, a program of before 2013, no text, or nothing in it that it knows', () => {
    expect(() => readIwork(zip('Index/Document.iwa', '.iwpv2', '.iwph'))).toThrow(why('password'))
    for (const file of [zip('index.apxl', 'thumbs/st0.jpg'), zip('index.xml'), zip('a.pages/index.xml.gz')]) expect(() => readIwork(file)).toThrow(why('oldIwork'))
    expect(() => readIwork(iwork(empty))).toThrow(why('noText'))
    expect(() => readIwork(zip('a.txt'))).toThrow(why('unsupported'))
  })

  it('opens the zip in a zip that some versions make', () => {
    const inside = iwork([[1, 10_000, { 4: to(2) }], text(2, 'inside')])
    expect(readIwork(zipSync({ 'a.pages/Index.zip': inside })).sections).toEqual([{ name: '', contents: [{ text: 'inside' }] }])
  })

  it('is too long when a few kilobytes unpack to a thousand times as much, also in the packing of Apple and in a zip in a zip', () => {
    const copies = Array.from({ length: 1024 }, (_, n) => Uint8Array.of(((n ? 64 : 63) - 1) * 4 + 2, 1, 0)) // so many bytes, from one place back
    const zeros = framed(joined([varint(65_536), Uint8Array.of(0, 0), ...copies])), times = 1000
    const start = joined([Uint8Array.of(74), varint(times * 65_536)]), about = joined([Uint8Array.of(8, 1, 24), varint(start.length + times * 65_536)])
    const head = joined([Uint8Array.of(8, 1, 18, about.length), about])
    const packed = joined([block(joined([varint(head.length), head, start])), ...Array<Uint8Array>(times).fill(zeros)])
    const inside = zipSync({ 'Index/Document.iwa': new Uint8Array(70_000_000), 'a.bin': [new Uint8Array(2_000_000), { level: 0 }] })
    for (const file of [zipSync({ 'Index/Document.iwa': packed }), zipSync({ 'a.pages/Index.zip': inside })]) {
      expect(file.length).toBeLessThan(100_000)
      expect(() => readIwork(file)).toThrow(why('tooLong'))
    }
  })

  it('reads a broken file to its end or says that it is damaged, and never hangs', () => {
    for (const reason of readBroken(fixture(KEYNOTE), readIwork, 100)) expect([null, 'damaged', 'noText', 'unsupported']).toContain(reason)
  })
})
