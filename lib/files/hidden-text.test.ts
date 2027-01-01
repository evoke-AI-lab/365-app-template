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

  it('ends in RTF with the paragraph whose style hides it, where the next one begins anew or has another style', () => {
    const rtf = (body: string) => textOf(readRtf(strToU8(`{\\rtf1{\\stylesheet{\\s0 Normal;}{\\s5\\v Gone;}}${body}}`)))
    for (const next of ['\\pard\\s0 ', '\\pard ', '\\s0 ']) expect(rtf(`\\pard\\s5 gone\\par${next}next\\par`), next).toEqual(['next'])
    expect(rtf('\\pard\\s5 gone\\par gone too\\par\\pard\\s5{\\v0 shown} gone\\par')).toEqual(['shown'])
    expect(rtf('a\\v  gone\\par\\pard\\s0 gone too\\v0\\par b')).toEqual(['a\n\nb'])
  })

  const odt = (body: string) => {
    const content = `<office:document-content><office:body><office:text>${body}</office:text></office:body></office:document-content>`
    return textOf(readOpenDocument(zipSync({ 'content.xml': strToU8(content) })))
  }

  it('can be a whole section of an OpenDocument text', () => {
    const body = '<text:section text:display="none"><text:p>gone<text:s/></text:p></text:section><text:p>a<text:hidden-text text:is-hidden="true">b</text:hidden-text>c</text:p>'
    expect(odt(body)).toEqual(['ac'])
  })

  it('can be a whole paragraph of an OpenDocument text, which a field in it hides, also one at its end', () => {
    const field = (isHidden: boolean) => `<text:hidden-paragraph text:condition="ooow:1" text:is-hidden="${isHidden}"/>`
    const shows = '<style:style style:name="T1" style:family="text"><style:text-properties text:display="true"/></style:style>'
    expect(odt(`${shows}<text:p>Question <text:span text:style-name="T1">1</text:span> Answer: 56${field(true)}</text:p><text:h>${field(true)}gone</text:h><text:p>Next</text:p>`)).toEqual(['Next'])
    // The standard shows the paragraph when one of its fields says so, and the field of a box hides only what is in the box.
    expect(odt(`<text:p>a${field(true)}${field(false)}</text:p><text:p>b${field(false)}</text:p>`)).toEqual(['a\nb'])
    expect(odt(`<text:p>c<draw:frame><draw:text-box><text:p>gone${field(true)}</text:p></draw:text-box></draw:frame>d</text:p>`)[0]).toMatch(/^c\s+d$/)
    const deleted = '<text:tracked-changes><text:changed-region><text:deletion><text:p>old</text:p></text:deletion></text:changed-region></text:tracked-changes>'
    expect(odt(`${deleted}<text:p>e</text:p><text:p>gone${field(true)}</text:p><text:p>f</text:p>`)).toEqual(['e\n\nf'])
  })
})
