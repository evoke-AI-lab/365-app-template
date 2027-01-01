import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readOffice } from './office'

const zip = (parts: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(parts).map(([path, text]) => [path, strToU8(text)])))
const rels = (...list: [id: string, target: string, mode?: string][]) =>
  `<Relationships>${list.map(([id, target, mode]) => `<Relationship Id="${id}" Target="${target}"${mode ? ` TargetMode="${mode}"` : ''}/>`).join('')}</Relationships>`
const p = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`

describe('a Word file', () => {
  const read = (body: string, more: Record<string, string> = {}) => readOffice('word', zip({ 'word/document.xml': `<w:document><w:body>${body}</w:body></w:document>`, ...more })).sections

  it('gives its paragraphs, headings and tables, in their order', () => {
    const table = `<w:tbl><w:tr><w:tc>${p('姓名')}</w:tc><w:tc>${p('分數')}</w:tc></w:tr><w:tr><w:tc>${p('')}</w:tc><w:tc>${p('9')}${p('10')}</w:tc></w:tr></w:tbl>`
    const heading = '<w:p><w:pPr><w:pStyle w:val="Heading2"/><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t>Marks</w:t></w:r></w:p>'
    expect(read(heading + p('R &amp; D ') + table + '<w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>')).toEqual([
      { name: '', contents: [{ text: '## Marks\nR & D \n姓名\t分數\t\n\t9 10\t\na\tb\nc' }] },
    ])
  })

  it('has a picture where it stands, a box of text once, and no text that was deleted', () => {
    const box = '<mc:AlternateContent><mc:Choice><w:t>box</w:t></mc:Choice><mc:Fallback><w:t>box</w:t></mc:Fallback></mc:AlternateContent>'
    const picture = '<w:drawing><a:blip r:embed="r1"/></w:drawing>'
    const [{ contents }] = read(`<w:p><w:r>${box}</w:r></w:p>${p('before')}<w:p>${picture}</w:p><w:del><w:delText>gone</w:delText></w:del>${p('after')}<a:blip r:embed="r2"/>`, {
      'word/_rels/document.xml.rels': rels(['r1', 'media/image1.png'], ['r2', 'https://example.com/a.png', 'External']),
      'word/media/image1.png': 'PNG',
    })
    expect(contents).toEqual([{ text: 'box\nbefore' }, { picture: 'word/media/image1.png' }, { text: 'after' }])
  })

  it('has the words and numbers of a chart, the footnotes, and a repeated header once', () => {
    const sections = read(`${p('See')}<c:chart r:id="r1"/>`, {
      'word/_rels/document.xml.rels': rels(['r1', 'charts/chart1.xml'], ['r2', 'footnotes.xml'], ['r3', 'header1.xml'], ['r4', '/word/header2.xml']),
      'word/charts/chart1.xml': '<c:chart><a:t>Rain</a:t><c:ser><c:cat><c:v>May</c:v></c:cat><c:val><c:v>304</c:v></c:val></c:ser></c:chart>',
      'word/footnotes.xml': p('a note'), 'word/header1.xml': p('Form 1'), 'word/header2.xml': p('Form 1'),
    })
    expect(sections).toEqual([
      { name: '', contents: [{ text: 'See\n\n[Chart: Rain\nMay | 304]' }] },
      { name: 'headers and footers', contents: [{ text: 'Form 1' }] },
      { name: 'footnotes', contents: [{ text: 'a note' }] },
    ])
  })
})

describe('a PowerPoint file', () => {
  it('gives its slides in the order of the show, with their pictures and the speaker\'s notes', () => {
    const slide = (text: string, more = '') => `<p:sld><a:p><a:r><a:t>${text}</a:t></a:r></a:p>${more}</p:sld>`
    const { sections } = readOffice('slides', zip({
      'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="256" r:id="r2"/><p:sldId id="257" r:id="r1"/></p:sldIdLst></p:presentation>',
      'ppt/_rels/presentation.xml.rels': rels(['r1', 'slides/slide1.xml'], ['r2', 'slides/slide2.xml']),
      'ppt/slides/slide1.xml': slide('Second'), 'ppt/slides/slide2.xml': slide('First', '<a:blip r:embed="r1"/>'),
      'ppt/slides/_rels/slide2.xml.rels': rels(['r1', '../media/a.jpg'], ['r2', '../notesSlides/notesSlide1.xml']),
      'ppt/notesSlides/notesSlide1.xml': '<p:notes><a:p><a:t>Ask them</a:t></a:p><a:p><a:t>1</a:t></a:p></p:notes>', 'ppt/media/a.jpg': 'JPG',
    }))
    expect(sections).toEqual([
      { name: 'slide 1 of 2', contents: [{ text: 'First' }, { picture: 'ppt/media/a.jpg' }, { text: "Speaker's notes: Ask them" }] },
      { name: 'slide 2 of 2', contents: [{ text: 'Second' }] },
    ])
  })
})

describe('an Excel file', () => {
  const book = (sheet: string, more: Record<string, string> = {}, pr = '') =>
    readOffice('sheet', zip({
      'xl/workbook.xml': `<workbook>${pr}<sheets><sheet name="1A &amp; 1B" sheetId="1" r:id="r1"/></sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': rels(['r1', 'worksheets/sheet1.xml']),
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
      ...more,
    })).sections

  it('gives a table with the letters of the columns and the numbers of the rows, gaps kept', () => {
    const [{ name, contents }] = book(
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2"/></row><row r="5"><c r="A5" t="inlineStr"><is><t>a\nb</t></is></c>' +
        '<c r="B5"><f>A1+1</f><v>0.30000000000000004</v></c><c r="C5" t="b"><v>1</v></c><c r="AB5" t="e"><v>#N/A</v></c></row>',
      { 'xl/sharedStrings.xml': '<sst><si><t>姓名</t><rPh><t>kana</t></rPh></si><si><r><t>分</t></r><r><t>數</t></r></si></sst>' },
    )
    expect(name).toBe('sheet "1A & 1B"')
    const lines = (contents[0] as { text: string }).text.split('\n')
    expect(lines[0].split('\t').slice(0, 4)).toEqual(['', 'A', 'B', 'C'])
    expect(lines[0].endsWith('\tZ\tAA\tAB')).toBe(true)
    expect(lines.slice(1)).toEqual(['1\t姓名\t\t分數', `5\ta b\t0.3\tTRUE${'\t'.repeat(25)}#N/A`])
  })

  it('counts the columns itself in a file that does not name them, and takes a hundred thousand rows', () => {
    const [{ contents }] = book('<row><c><v>1</v></c><c/><c><v>3</v></c></row>'.repeat(200_000))
    const lines = (contents[0] as { text: string }).text.split('\n')
    expect([lines.length, lines[0], lines.at(-1)]).toEqual([200_001, '\tA\tB\tC', '200000\t1\t\t3'])
  }, 20_000) // half a second by itself, and several where CI runs all tests twice at once

  it('writes a date, a time and a percentage as Excel shows them', () => {
    const styles = '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="yyyy&quot;年&quot;m&quot;月&quot;d"/><numFmt numFmtId="165" formatCode="[Red]0.0;&quot;day&quot;"/><numFmt numFmtId="166" formatCode="[h]:mm"/></numFmts>' +
      '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="20"/><xf numFmtId="9"/><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="31"/></cellXfs></styleSheet>'
    const cells = [[0, 46_386], [1, 46_386], [2, 46_386.5], [3, 0.375], [4, 0.07], [5, 1.5], [6, 1.5], [7, 46_387]].map(([s, v], n) => `<c r="${'ABCDEFGH'[n]}1" s="${s}"><v>${v}</v></c>`).join('')
    const text = (sections: ReturnType<typeof book>) => (sections[0].contents[0] as { text: string }).text.split('\n')[1]
    expect(text(book(`<row r="1">${cells}</row>`, { 'xl/styles.xml': styles }))).toBe('1\t46386\t2026-12-30\t2026-12-30\t09:00\t7%\t1.5\t36:00\t2026-12-31')
    expect(text(book('<row r="1"><c r="A1" s="1"><v>0</v></c></row>', { 'xl/styles.xml': styles }, '<workbookPr date1904="1"/>'))).toBe('1\t1904-01-01')
  })

  it('has the day of a date whose weekday stands beside it, as in the long date of a British or a Chinese Excel', () => {
    const codes = ['[$-809]dddd\\,\\ d\\ mmmm\\ yyyy;@', 'yyyy&quot;年&quot;m&quot;月&quot;d&quot;日&quot;\\ dddd', 'yyyy/m/d\\ ddd', 'mm/dd\\ ddd', 'hh:mm\\ mm/dd/yyyy']
    const styles = `<styleSheet><numFmts>${codes.map((code, n) => `<numFmt numFmtId="${164 + n}" formatCode="${code}"/>`).join('')}</numFmts>` +
      `<cellXfs>${codes.map((_, n) => `<xf numFmtId="${164 + n}"/>`).join('')}</cellXfs></styleSheet>`
    const row = (number: number, day: number) => `<row r="${number}">${codes.map((_, n) => `<c s="${n}"><v>${day}</v></c>`).join('')}</row>`
    const [{ contents }] = book(row(1, 46_387) + row(2, 46_388.5), { 'xl/styles.xml': styles })
    expect((contents[0] as { text: string }).text.split('\n').slice(1)).toEqual([
      '1\t2026-12-31\t2026-12-31\t2026-12-31\tThursday 31 December\t2026-12-31', '2\t2027-01-01\t2027-01-01\t2027-01-01\tFriday 1 January\t2027-01-01 12:00',
    ])
  })

  it('has the pictures and charts that lie on a sheet, and leaves out an empty one', () => {
    expect(book('')).toEqual([])
    const sheet = { 'xl/worksheets/sheet1.xml': '<worksheet><sheetData/><drawing r:id="r1"/></worksheet>', 'xl/worksheets/_rels/sheet1.xml.rels': rels(['r1', '../drawings/drawing1.xml']) }
    const [{ contents }] = book('', { ...sheet, 'xl/drawings/drawing1.xml': '<xdr:pic><a:blip r:embed="r1"/></xdr:pic>', 'xl/drawings/_rels/drawing1.xml.rels': rels(['r1', '../media/image1.png']), 'xl/media/image1.png': 'PNG' })
    expect(contents).toEqual([{ picture: 'xl/media/image1.png' }])
  })
})

describe('an Office file that names one part of it again and again', () => {
  const headers = (times: number, header: string) => zip({
    'word/document.xml': p('x'), 'word/header1.xml': header,
    'word/_rels/document.xml.rels': rels(...Array.from({ length: times }, (_, n): [string, string] => [`r${n}`, 'header1.xml'])),
  })

  it('is too long when that makes too much text, and damaged when it makes too much to read and says nothing', () => {
    expect(readOffice('word', headers(50, p('Form 1'))).sections.at(-1)).toEqual({ name: 'headers and footers', contents: [{ text: 'Form 1' }] })
    expect(() => readOffice('word', headers(1000, p('x'.repeat(100_000))))).toThrow(expect.objectContaining({ why: 'tooLong' }))
    expect(() => readOffice('word', headers(1000, `<!--${'x'.repeat(1_000_000)}-->`))).toThrow(expect.objectContaining({ why: 'damaged' }))
  })
})

describe('an Office file of a few kilobytes', () => {
  it('is too long when it unpacks to a thousand times as much, which would fill the memory', () => {
    const file = zip({ 'word/document.xml': `<w:p>${' '.repeat(60_000_000)}</w:p>` })
    expect(file.length).toBeLessThan(100_000)
    expect(() => readOffice('word', file)).toThrow(expect.objectContaining({ why: 'tooLong' }))
  })
})

describe('what is no Office file', () => {
  it('is called damaged: half a file, and a zip of something else', () => {
    const whole = zip({ 'word/document.xml': p('x') })
    for (const file of [whole.subarray(0, 40), zip({ 'readme.xml': 'x' })]) expect(() => readOffice('word', file)).toThrow(expect.objectContaining({ why: 'damaged' }))
  })
})
