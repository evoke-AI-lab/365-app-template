import { strToU8, zipSync } from 'fflate'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { readOpenDocument } from './open-document'
import { OpenFormats } from './open-format'

const read = (name: string) => readOpenDocument(fixture(name)).sections
const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([path, text]) => [path, strToU8(text)])))
const made = (kind: string, body: string, more: Record<string, string> = {}) =>
  readOpenDocument(zip({ 'content.xml': `<office:document-content><office:body><office:${kind}>${body}</office:${kind}></office:body></office:document-content>`, ...more })).sections
const linesOf = (sections: ReturnType<typeof made>, n = 0) => (sections[n].contents[0] as { text: string }).text.split('\n')
const why = (reason: string) => expect.objectContaining({ why: reason })

describe('an OpenDocument text', () => {
  it('that LibreOffice wrote gives its headings, paragraphs, tables and pictures, and what stands beside them, without what was deleted', () => {
    const [letter, ...beside] = read('letter-libreoffice.odt')
    expect(linesOf([letter])).toEqual([
      '# 校外學習日 Field trip',
      '各位家長：學校將於二零二七年一月舉行校外學習日。Dear parents, we are going to the wetland park.',
      '## 安排 Arrangements',
      '項目 Item\t\t時間 Time\t',
      '集合 Meet\t操場 Playground\t08:30\t',
      '回程 Return\t\t\t',
      '詳情見 學校網頁 school page。',
      'Bring water\tand a hat – “sunny”.',
      '費用 Cost: 50元',
      '記住帶水！ Remember!',
      'The end 完',
    ])
    const [, picture, ...more] = letter.contents
    expect(more).toEqual([])
    const bytes = readOpenDocument(fixture('letter-libreoffice.odt')).bytes!((picture as { picture: string }).picture)!
    expect(String.fromCharCode(...bytes.subarray(1, 4))).toBe('PNG')
    expect(beside).toEqual([
      { name: 'headers and footers', contents: [{ text: '中一級 Form 1\nPage 1' }] },
      { name: 'footnotes', contents: [{ text: '天水圍，近輕鐵站。Near the light rail.' }] },
      { name: 'comments', contents: [{ text: '請核對金額 Check the amount' }] },
    ])
  })

  it('that a Mac wrote by itself is read as well', () => {
    expect(linesOf(read('note-textutil.odt'))).toEqual([
      '實驗紀錄 Lab note', '水在攝氏一百度沸騰。Water boils at 100 °C – “at sea level”.', '時間 Time\t溫度 °C\t', '0 min\t25\t', '5 min\t\t', 'Café naïve 😀 完',
    ])
  })

  it('has the spaces that it counts, a formula in words, and one picture where a frame has the same in two formats', () => {
    const frame = (inside: string) => `<draw:frame><svg:title>alt</svg:title>${inside}</draw:frame>`
    const image = (href: string) => `<draw:image xlink:href="${href}"/>`
    const body = `<text:p>a\n  <text:s text:c="2"/>b<text:s text:c="1000000000"/>${frame(`<draw:object xlink:href="./Object 1"/>${image('./ObjectReplacements/Object 1')}`)}</text:p>` +
      `<text:p>${frame(image('Pictures/1.svg') + image('Pictures/1.png'))}${frame(image('https://example.com/a.png'))}c</text:p>`
    expect(made('text', body, { 'Object 1/content.xml': '<math><mi>x</mi><annotation encoding="StarMath 5.0">x = b over 2</annotation></math>' })).toEqual([
      { name: '', contents: [{ text: `a   b${' '.repeat(100)}[Formula: x = b over 2]` }, { picture: 'Pictures/1.png' }, { text: 'c' }] },
    ])
  })
})

describe('an OpenDocument presentation', () => {
  it('that LibreOffice wrote gives its slides in order, with their pictures and the speaker\'s notes', () => {
    expect(read('lesson-libreoffice.odp')).toEqual([
      { name: 'slide 1 of 3', contents: [{ text: '水的循環 The water cycle\n蒸發 Evaporation\n凝結 Condensation' }, { text: "Speaker's notes: 問學生：雨從哪裏來？ Ask where rain comes from." }] },
      { name: 'slide 2 of 3', contents: [{ text: 'Rain gauges\nRead at 9 a.m.\nWrite it down\n一個自由文字框 A loose box' }, { picture: expect.stringMatching(/^Pictures\/.+\.png$/) }] },
      { name: 'slide 3 of 3', contents: [{ text: '總結 Summary\n水不會消失 Water never disappears' }, { text: "Speaker's notes: Collect the worksheets 收回工作紙" }] },
    ])
  })

  it('says that it has left out a unit when a cell of a sheet has one beside its number', () => {
    const unread = (cell: string) => {
      const styles = ['', '元'].map((unit, n) => `<number:number-style style:name="N${n}"><number:number/><number:text>${unit || ')'}</number:text></number:number-style>` +
        `<style:style style:name="ce${n}" style:family="table-cell" style:data-style-name="N${n}"/>`).join('')
      const sheet = `<table:table><table:table-row><table:table-cell office:value="12.5" ${cell}><text:p>x</text:p></table:table-cell></table:table-row></table:table>`
      const content = `<office:document-content><office:automatic-styles>${styles}</office:automatic-styles><office:body><office:spreadsheet>${sheet}</office:spreadsheet></office:body></office:document-content>`
      const { sections, unread: left } = readOpenDocument(zip({ 'content.xml': content }))
      expect(linesOf(sections)).toEqual(['\tA', '1\t12.5'])
      return [...(left ?? [])]
    }
    expect(unread('office:value-type="currency" office:currency="HKD"')).toEqual(['units'])
    expect(['ce0', 'ce1'].map((name) => unread(`office:value-type="float" table:style-name="${name}"`))).toEqual([[], ['units']])
  })

  it('has the remarks on a slide after it', () => {
    const remark = '<office:annotation><dc:creator>Me</dc:creator><text:p>Too long?</text:p></office:annotation>'
    expect(made('presentation', `<draw:page><draw:frame><draw:text-box><text:p>Title</text:p></draw:text-box></draw:frame>${remark}</draw:page>`)).toEqual([
      { name: 'slide 1 of 1', contents: [{ text: 'Title' }, { text: 'Comments: Too long?' }] },
    ])
  })

  it('leaves out the place where the number of a slide will be', () => {
    expect(made('presentation', '<draw:page><draw:frame><draw:text-box><text:p>a <text:page-number>&lt;number&gt;</text:page-number></text:p></draw:text-box></draw:frame></draw:page>'))
      .toEqual([{ name: 'slide 1 of 1', contents: [{ text: 'a' }] }])
  })
})

describe('an OpenDocument spreadsheet', () => {
  it('that LibreOffice wrote gives its sheets as tables, with dates, times, percentages, and numbers that are not rounded', () => {
    const sheets = read('marks-libreoffice.ods')
    expect(sheets.map(({ name }) => name)).toEqual(['sheet "1A 分數"', 'sheet "Questions"', 'sheet "Hidden"'])
    expect(linesOf(sheets)).toEqual([
      '\tA\tB\tC\tD\tE\tF\tG',
      '1\t姓名 Name\t測驗 Test\t總分 Total\t日期 Date\t時間 Time\t比率 Rate\t及格 Pass',
      '2\t學生甲\t61.5\t71.5\t2026-12-31\t09:05\t7%\tTRUE',
      '3\tPupil B\t0.1\t0.3\t2027-01-02\t\t\tFALSE',
      '7\t學生甲!\t12345678\t#DIV/0!\t-3\t-3\t1.25',
    ])
  })

  it('has rows and cells that are the same as often as they are there, and a chart with its numbers', () => {
    const [{ contents }] = read('rain-libreoffice.ods')
    const same = '\tsame 一樣'.repeat(3)
    expect(contents).toEqual([
      { text: `\tA\tB\tC\n1\t月份 Month\t雨量 Rain (mm)\n2\t五月 May\t304.5\t609\n3\t六月 June\t456.25\n10${same}\n11${same}\n12${same}` },
      { text: '[Chart: 兩個月的雨量 Two wet months\n\t雨量 Rain (mm)\t\n五月 May\t304.5\t\n六月 June\t456.25]' },
    ])
  })

  const row = (times: number, cells: string) => `<table:table-row table:number-rows-repeated="${times}">${cells}</table:table-row>`
  const cell = (times: number, text: string) => `<table:table-cell table:number-columns-repeated="${times}">${text && `<text:p>${text}</text:p>`}</table:table-cell>`
  const sheet = (rows: string, times = 1) => made('spreadsheet', `<table:table table:name="S">${rows}</table:table>`.repeat(times))

  it('does not write out a million empty rows, and is damaged when it has more columns than any sheet', () => {
    expect(linesOf(sheet(row(1_048_570, cell(16_384, '')) + row(1, cell(2, '') + cell(1, 'x') + cell(16_381, '')) + row(5, cell(16_384, ''))))).toEqual(['\tA\tB\tC', '1048571\t\t\tx'])
    for (const rows of [row(1, cell(1e15, 'x')), row(1, cell(1e9, '') + cell(1, 'x'))]) expect(() => sheet(rows)).toThrow(why('damaged'))
  })

  it('is too long when it says more cells than a browser has room for, or the same long text in many small sheets', () => {
    // The last one has a cell in each row, and 261 bytes: a row takes memory too, however little is in it.
    for (const rows of [row(1_048_576, cell(16_384, 'x')), row(1e15, cell(1, 'x')), row(1_300_000, cell(1, 'x'))]) expect(() => sheet(rows)).toThrow(why('tooLong'))
    const long = row(20_000, cell(1, 'x'.repeat(1000)))
    expect(sheet(long, 2)).toHaveLength(2)
    expect(() => sheet(long, 50)).toThrow(why('tooLong'))
  })

  it('is too long when its rows never end, before more cells are written out than there may be', () => {
    const cells = vi.spyOn(OpenFormats.prototype, 'of') // it is asked once for each cell, which says here that it is 16,384 of them
    onTestFinished(() => cells.mockRestore())
    expect(() => sheet(`<table:table-row>${cell(16_384, 'x')}</x>`.repeat(2000))).toThrow(why('tooLong'))
    expect((cells.mock.calls.length - 1) * 16_384).toBeLessThanOrEqual(5_000_000) // the last one was refused
  })

  it('is read when it is full to the last row that there is, and counts each cell once', () => {
    const lines = linesOf(sheet(row(1_048_576, cell(1, 'x'))))
    expect([lines.length, lines.at(-1)]).toEqual([1_048_577, '1048576\tx'])
    expect(sheet(row(1, cell(16_384, 'x')), 160)).toHaveLength(160)
  }, 20_000) // a second by itself, and several where CI runs all tests twice at once

  it('has a date and a time as far as the style of the cell shows them, which its row, its column or another style can say', () => {
    const style = (name: string, more: string) => `<style:style style:name="${name}" style:family="table-cell" ${more}/>`
    const format = (name: string, inside: string, more = '') => `<number:date-style style:name="${name}"${more}>${inside}</number:date-style>`
    const length = '<number:time-style style:name="N3" number:truncate-on-overflow="false"><number:hours/><number:text>:</number:text><number:minutes/></number:time-style>'
    const styles = `<office:styles>${format('N1', '<number:year/>')}${style('Year', 'style:data-style-name="N1"')}</office:styles>`
    const own = format('N2', '<number:month number:textual="true"/>') + length + style('month', 'style:data-style-name="N2"') + style('year', 'style:parent-style-name="Year"') +
      style('hours', 'style:data-style-name="N3"') + style('circle', 'style:parent-style-name="circle"') +
      format('N4', '<number:hours/><number:minutes/><number:seconds/>') + style('clock', 'style:data-style-name="N4"')
    const date = (more = '') => `<table:table-cell ${more} office:value-type="date" office:date-value="2026-12-31T09:30:00"><text:p>x</text:p></table:table-cell>`
    const time = (more = '') => `<table:table-cell ${more} office:value-type="time" office:time-value="PT36H30M00S"><text:p>x</text:p></table:table-cell>`
    const byName = (name: string) => `table:style-name="${name}"`, byDefault = (name: string) => `table:default-cell-style-name="${name}"`
    const content = `<office:document-content><office:automatic-styles>${own}</office:automatic-styles><office:body><office:spreadsheet><table:table table:name="S">` +
      `<table:table-column table:number-columns-repeated="2"/><table:table-column ${byDefault('month')}/><table:table-column ${byDefault('hours')}/>` +
      `<table:table-row>${date(byName('month'))}${date(byName('year'))}${date()}${time()}</table:table-row>` +
      `<table:table-row ${byDefault('year')}>${date()}${date(byName('circle'))}${date(byName('hours'))}${time()}${date(byName('clock'))}</table:table-row></table:table></office:spreadsheet></office:body></office:document-content>`
    expect(linesOf(readOpenDocument(zip({ 'content.xml': content, 'styles.xml': `<office:document-styles>${styles}</office:document-styles>` })).sections))
      .toEqual(['\tA\tB\tC\tD\tE', '1\tDecember\t2026\tDecember\t36:30', '2\t2026\t2026-12-31 09:30:00\t09:30\t12:30:00\t09:30:00'])
  })

  it('shows a remark, a hidden copy of another file and the text of a shape for what they are', () => {
    const cells = '<table:table-cell office:value-type="time" office:time-value="PT27H05M00.5S"><office:annotation><text:p>remark</text:p></office:annotation><text:p>27:05</text:p></table:table-cell>' +
      '<table:table-cell office:value-type="date" office:date-value="2026-12-30T12:00:00"><text:p>noon</text:p><draw:frame><draw:text-box><text:p>box</text:p></draw:text-box></draw:frame></table:table-cell>'
    const other = '<table:table table:name="file:///x.ods"><table:table-source/><table:table-row><table:table-cell><text:p>other</text:p></table:table-cell></table:table-row></table:table>'
    expect(made('spreadsheet', `<table:table table:name="S"><table:table-row>${cells}</table:table-row></table:table>${other}`)).toEqual([
      { name: 'sheet "S"', contents: [{ text: '\tA\tB\n1\t27:05:00.5\t2026-12-30 12:00:00' }, { text: 'box' }, { text: 'Comments on cells:\nA1: remark' }] },
    ])
  })
})

describe('an OpenDocument file that cannot be read', () => {
  it('says why: it has a password, is a drawing, or is broken', () => {
    expect(() => read('locked-libreoffice.ods')).toThrow(why('password'))
    expect(() => made('drawing', '<draw:page/>')).toThrow(why('unsupported'))
    expect(() => readOpenDocument(zip({ 'styles.xml': 'x' }))).toThrow(why('damaged'))
    expect(readBroken(fixture('note-textutil.odt'), readOpenDocument)).toContain('damaged')
  })
})
