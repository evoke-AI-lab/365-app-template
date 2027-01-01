import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fixture } from './fixtures'
import { NothingToRead, labelOf, readFiles } from './read'
import type { Piece, Why } from './types'

const chosen = (name: string, content: BlobPart) => ({ file: new File([content], name), path: `1A/${name}` })
const word = zipSync({ 'word/document.xml': strToU8('<w:p><w:t>Hello</w:t></w:p>') }) as Uint8Array<ArrayBuffer>

async function read(files: ReturnType<typeof chosen>[], question = 'What is this?') {
  const pieces: Piece[] = []
  const problems: [number, Why][] = []
  const error = await (async () => {
    for await (const piece of readFiles(files, question, { onFile() {}, onProblem: (n, why) => problems.push([n, why]) })) pieces.push(piece)
  })().catch((e: unknown) => e)
  return { pieces, problems, error }
}

describe('readFiles', () => {
  it('gives what is in the files, in their order, by their numbers and not by their names', async () => {
    const { pieces, problems, error } = await read([chosen('Chan Tai Man.txt', 'my essay'), chosen('Lee.docx', word)])
    expect(pieces).toEqual([{ label: 'File 1', text: 'my essay' }, { label: 'File 2', text: 'Hello' }])
    expect([problems, error]).toEqual([[], undefined])
  })

  it('goes on after a file that it cannot read, tells the visitor why, and tells the AI that something is missing', async () => {
    const { pieces, problems, error } = await read([chosen('a.txt', ''), chosen('b.zip', 'PK\x03\x04'), chosen('c.docx', word.slice(0, 40)), chosen('d.txt', 'read me')])
    expect(problems).toEqual([[1, 'empty'], [2, 'unsupported'], [3, 'damaged']])
    expect(pieces.at(0)).toEqual({ label: 'File 1 could not be read to its end' })
    expect(pieces.at(-1)).toEqual({ label: 'File 4', text: 'read me' })
    expect(error).toBeUndefined()
  })

  it('tells the AI that hidden text of an OpenDocument sheet or slide is among the rest, and of a text leaves it out', async () => {
    const hidden = '<text:p>seen<text:span text:style-name="H"> hidden</text:span></text:p>'
    const open = (kind: string, body: string, display: string) => zipSync({ 'content.xml': strToU8(
      `<office:document-content><style:style style:name="H" style:family="text"><style:text-properties text:display="${display}"/></style:style><office:body><office:${kind}>${body}</office:${kind}></office:body></office:document-content>`,
    ) }) as Uint8Array<ArrayBuffer>
    const sheet = `<table:table table:name="S"><table:table-row><table:table-cell>${hidden}</table:table-cell></table:table-row></table:table>`
    const slide = `<draw:page><draw:frame><draw:text-box>${hidden}</draw:text-box></draw:frame></draw:page>`
    const { pieces } = await read([
      chosen('a.ods', open('spreadsheet', sheet, 'none')), chosen('b.odp', open('presentation', slide, 'none')), chosen('c.odt', open('text', hidden, 'none')), chosen('d.ods', open('spreadsheet', sheet, 'true')),
    ])
    expect(pieces).toEqual([
      { label: 'File 1, sheet "S"', text: '\tA\n1\tseen hidden' }, { label: 'File 1: some of its text may be hidden on the page, and stands here like the rest' },
      { label: 'File 2, slide 1 of 1', text: 'seen hidden' }, { label: 'File 2: some of its text may be hidden on the page, and stands here like the rest' },
      { label: 'File 3', text: 'seen' }, { label: 'File 4, sheet "S"', text: '\tA\n1\tseen hidden' },
    ])
  })

  it('finds nothing to read in a Word file whose text is all hidden, or that is empty', async () => {
    const hidden = zipSync({ 'word/document.xml': strToU8('<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>gone</w:t></w:r></w:p>') }) as Uint8Array<ArrayBuffer>
    const { pieces, problems } = await read([chosen('a.docx', hidden), chosen('b.docx', ''), chosen('c.txt', 'read me')])
    expect(problems).toEqual([[1, 'empty'], [2, 'empty']])
    expect(JSON.stringify(pieces)).not.toContain('gone')
  })

  it('says of a text that no browser has room for that it is too long, and not that it is damaged', async () => {
    const log = chosen('a.log', 'one line')
    Object.defineProperty(log.file, 'size', { value: 600_000_000 })
    expect((await read([log])).problems).toEqual([[1, 'tooLong']])
  })

  it('reads an old Office file whatever its name says, and tells the AI that its pictures are missing', async () => {
    const { pieces, problems } = await read([chosen('note', fixture('note-textutil.doc'))])
    expect(pieces).toEqual([{ label: 'File 1', text: expect.stringContaining('實驗紀錄') }, { label: 'File 1: pictures and charts in it, if there are any, were not read' }])
    expect(problems).toEqual([])
  })

  it('tells the AI what was not read, of a new file only when it is there', async () => {
    const sheet = (style: number, more: Record<string, string> = {}) => zipSync(Object.fromEntries(Object.entries({
      'xl/workbook.xml': '<workbook><sheets><sheet name="S" r:id="a"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/styles.xml': '<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="44"/></cellXfs></styleSheet>',
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1"><c r="A1" s="${style}"><v>12.5</v></c></row></sheetData></worksheet>`, ...more,
    }).map(([path, xml]) => [path, strToU8(xml)]))) as Uint8Array<ArrayBuffer>
    const rels = { 'xl/worksheets/_rels/sheet1.xml.rels': '<Relationships><Relationship Id="b" Target="../comments1.xml"/></Relationships>' }
    const { pieces } = await read([chosen('a.xlsx', sheet(0)), chosen('b.xlsx', sheet(1, rels))])
    expect(pieces).toEqual([
      { label: 'File 1, sheet "S"', text: '\tA\n1\t12.5' }, { label: 'File 2, sheet "S"', text: '\tA\n1\t12.5' },
      { label: 'File 2: units that its cells show beside a number, such as a currency, were not read' }, { label: 'File 2: comments in it, if there are any, were not read' },
    ])
  })

  it('has a mark for a symbol that only its font explains, and tells the AI that it stands for one', async () => {
    const text = (inside: string) => zipSync({ 'word/document.xml': strToU8(`<w:p><w:r>${inside}</w:r></w:p>`) }) as Uint8Array<ArrayBuffer>
    const known = text('<w:sym w:font="Symbol" w:char="F057"/><w:sym w:font="Arial" w:char="00B0"/>')
    const unknown = text('<w:sym w:font="Webdings" w:char="F057"/><w:t>\uf061</w:t>')
    expect((await read([chosen('a.docx', known), chosen('b.docx', unknown)])).pieces).toEqual([
      { label: 'File 1', text: 'Ω°' }, { label: 'File 2', text: '\ufffd\ufffd' }, { label: 'File 2: symbols that stand in it as \ufffd were not read' },
    ])
  })

  it('does not say that a file is empty when it may have pictures that are not read', async () => {
    expect((await read([chosen('scan.rtf', '{\\rtf1{\\pict 00}}')])).problems).toEqual([[1, 'noText']])
  })

  it('looks at the picture of the first page where an iWork file has no text, and says that the others are missing', async () => {
    const pages = zipSync({ 'preview.jpg': strToU8('no picture') }) as Uint8Array<ArrayBuffer>
    expect((await read([chosen('poster.pages', pages)])).pieces).toEqual([{ label: 'File 1, its first page (others cannot be read): a picture here could not be read' }])
  })

  it('ends with an error when nothing could be read at all', async () => {
    expect((await read([chosen('a.txt', '')])).error).toBeInstanceOf(NothingToRead)
  })
})

describe('labelOf', () => {
  it('has the name of a file only when the visitor wrote it in the question', () => {
    expect(labelOf(2, 'Budget 2027.xlsx', 'Add up budget 2027, please')).toBe('File 2 (Budget 2027.xlsx)')
    expect(labelOf(2, 'Budget 2027.xlsx', 'Add up the second file')).toBe('File 2')
    expect(labelOf(3, 'a.txt', 'Is this a poem?')).toBe('File 3')
  })
})
