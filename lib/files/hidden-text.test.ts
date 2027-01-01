import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fixture } from './fixtures'
import { readOffice } from './office'
import { readOldOffice } from './old-office'
import { readOpenDocument } from './open-document'
import { readRtf } from './rtf'
import type { Reading } from './section'

const textOf = ({ sections }: Reading) => sections.flatMap(({ contents }) => contents.map((c) => ('text' in c ? c.text : 'a picture')))

describe('hidden text', () => {
  // One document in four formats. LibreOffice made the others from the `.docx`. What is hidden in it says ANSWER.
  it('is not given to the AI, whether its own look, its style or the style of its paragraph hides it', () => {
    const shown = [
      'Question 1: 7 x 8 = ?', '', 'shown in a hiding paragraph style', '', 'Shown, its style shows again', 'Question 2 end', 'Both styles hide, so it shows', '', 'Last',
    ].join('\n')
    expect({
      docx: textOf(readOffice('word', fixture('hidden-made.docx'))), doc: textOf(readOldOffice(fixture('hidden-libreoffice.doc'))),
      rtf: textOf(readRtf(fixture('hidden-libreoffice.rtf'))), odt: textOf(readOpenDocument(fixture('hidden-libreoffice.odt'))),
    }).toEqual({ docx: [shown], doc: [shown], rtf: [shown], odt: [shown] })
  })

  const word = (body: string) => textOf(readOffice('word', zipSync({ 'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`) })))
  const run = (inside: string, look = '') => `<w:r><w:rPr>${look}</w:rPr>${inside}</w:r>`

  it('takes with it what stands in it, and nothing else: not what was hidden once, and not the text after a hidden mark', () => {
    const box = `<w:txbxContent><w:p>${run('<w:t>in the box</w:t>')}</w:p></w:txbxContent>`
    expect(word(`<w:p>${run('<w:t>a</w:t>')}${run(`<w:t>b</w:t><w:tab/><w:br/>${box}`, '<w:vanish/>')}${run('<w:t>c</w:t>')}</w:p>`)).toEqual(['ac'])
    expect(word(`<w:p><w:pPr><w:rPr><w:vanish/></w:rPr></w:pPr>${run('<w:t>d</w:t>', '<w:rPrChange><w:rPr><w:vanish/></w:rPr></w:rPrChange>')}</w:p>`)).toEqual(['d'])
    expect(word(`<w:p>${run('<w:t>e</w:t>', '<w:vanish w:val="false"/><w:webHidden/>')}</w:p>`)).toEqual(['e'])
  })

  it('ends in RTF where its group ends, or where the look of the text begins anew', () => {
    const rtf = (body: string) => textOf(readRtf(strToU8(`{\\rtf1 ${body}}`)))
    expect(rtf('1: 7 x 8 = ?{\\v  Answer: 56} 2\\v x\\v0 3\\v y\\plain 4')).toEqual(['1: 7 x 8 = ? 234'])
  })

  it('can be a whole section of an OpenDocument text', () => {
    const body = '<text:section text:display="none"><text:p>gone<text:s/></text:p></text:section><text:p>a<text:hidden-text text:is-hidden="true">b</text:hidden-text>c</text:p>'
    const content = `<office:document-content><office:body><office:text>${body}</office:text></office:body></office:document-content>`
    expect(textOf(readOpenDocument(zipSync({ 'content.xml': strToU8(content) })))).toEqual(['ac'])
  })
})
