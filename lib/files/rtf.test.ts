import { describe, expect, it } from 'vitest'
import { fixture } from './fixtures'
import { readBroken } from './fixtures/broken'
import { readRtf } from './rtf'

const read = (file: Uint8Array) => readRtf(file).sections
const written = (rtf: string) => Uint8Array.from(rtf, (c) => c.charCodeAt(0))
const textOf = (body: string, head = '\\ansi') => read(written(`{\\rtf1${head} ${body}}`)).map(({ name, contents }) => [name, contents[0]])
const damaged = expect.objectContaining({ why: 'damaged' })

describe('an RTF file', () => {
  it('that Word or LibreOffice wrote gives its headings, paragraphs and tables, and what stands beside them, without what was deleted', () => {
    for (const name of ['letter-word.rtf', 'letter-libreoffice.rtf']) {
      const [letter, ...beside] = read(fixture(name))
      expect((letter.contents[0] as { text: string }).text.split('\n'), name).toEqual([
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
      ])
      expect(beside, name).toEqual([
        { name: 'text boxes', contents: [{ text: '記住帶水！ Remember!' }] },
        { name: 'headers and footers', contents: [{ text: '中一級 Form 1\nPage 1' }] },
        { name: 'footnotes', contents: [{ text: '天水圍，近輕鐵站。Near the light rail.' }] },
        { name: 'comments', contents: [{ text: '請核對金額 Check the amount' }] },
      ])
    }
  })

  it('that a Mac wrote by itself is read as well', () => {
    expect(read(fixture('note-textutil.rtf'))).toEqual([{
      name: '',
      contents: [{ text: '實驗紀錄 Lab note\n水在攝氏一百度沸騰。Water boils at 100 °C – “at sea level”.\n時間 Time\t溫度 °C\t\n0 min\t25\t\n5 min\t\t\nCafé naïve 😀 完' }],
    }])
  })

  it('from Hong Kong is read in its own code page or in that of the font, also where half a character looks like a letter', () => {
    expect(textOf("\\'b7s\\'b2\\'d3\\'a9\\'fa\\'c5\\'e9!", '\\ansi\\ansicpg950')).toEqual([['', { text: '新細明體!' }]])
    const fonts = '{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}{\\f1\\fnil\\fcharset136 \\\'b7s\\\'b2\\\'d3;}{\\f2\\fnil\\fcharset134 SimSun;}}'
    expect(textOf(`\\ansicpg950${fonts}\\f0 caf\\'e9 {\\f1 \\'a4\r\n\\'a4}{\\f2 \\'d6\\'d0}\\'e9`)).toEqual([['', { text: 'café 中中é' }]])
  })

  it('has a character of Unicode once, without what stands there for older programs', () => {
    expect(textOf("\\u20013?\\u25991\\'a4{\\uc2\\u-10179\\'3f\\'3f\\u-8704\\'3f\\'3f}{\\uc0\\u8364 5}\\u233 e{\\b f}")).toEqual([['', { text: '中文😀€5éf' }]])
  })

  it('has it once also when a word stands there and not a letter, and then goes on with what comes after that word', () => {
    expect(textOf('2019\\u8211\\endash 2020, a\\u20013\\par Next, \\uc2 b\\u25991\\-\\b c\\uc0\\u233\\par d')).toEqual([['', { text: '2019–2020, a中Next, b文cé\nd' }]])
  })

  it('has the letter for a symbol, as Word writes it: a field without a result, or a letter in another font', () => {
    const fonts = '{\\fonttbl{\\f3\\fbidi \\fdecor\\fcharset2\\fprq2{\\*\\panose 05050102010706020507}Symbol;}{\\f5\\fnil\\fcharset2 Wingdings;}{\\f6 Arial{\\*\\falt Symbol};}}'
    const field = (code: string, result = '') => `{\\field{\\*\\fldinst {\\b SYMBOL ${code} \\\\s 12}}{\\fldrslt\\f3\\fs24${result}}}`
    const body = `7 ${field('87 \\\\f "Symbol"')}, ${field('163 \\\\f "Symbol"', " \\'a3")}, ${field('63 \\\\f "Webdings"')}, {\\f3 \\'61\\u-3998\\'62}, {\\f5\\u61692 ?}, {\\f6 a}, {\\v ${field('87')}}{\\field{\\*\\fldinst PAGE}{\\fldrslt 8}}`
    expect(textOf(fonts + body)).toEqual([['', { text: '7 Ω, ≤, \ufffd, αβ, ✓, a, 8' }]])
  })

  it('has the letters for a long text in a font of symbols', () => {
    expect(textOf(`{\\fonttbl{\\f3 Symbol;}}\\f3 ${'W'.repeat(300_000)}`)).toEqual([['', { text: 'Ω'.repeat(300_000) }]])
  })

  it('has a tab where there is one as it is, and not only where a word says it', () => {
    expect(textOf('a\tb\\tab c')).toEqual([['', { text: 'a\tb\tc' }]])
  })

  it('leaves out pictures, styles, how a field is made, and every group that it does not know', () => {
    const picture = "{\\pict\\wmetafile8 0102ff}{\\*\\shppict{\\pict\\bin5 {{}}\\ ab}}{\\object{\\*\\objdata 01}{\\result old}}"
    const body = `{\\stylesheet{\\s1 Heading;}}{\\info{\\author Somebody}}a${picture}{\\field{\\*\\fldinst PAGE}{\\fldrslt 7}}{\\*\\unknown{\\b x}}{\\v0 b}{\\deleted gone}\\~\\{c\\}\\_d`
    expect(textOf(body)).toEqual([['', { text: 'a7b {c}-d' }]])
    expect(textOf('{\\b0\\*\\cs7 a star that does not stand first means nothing}')).toEqual([['', { text: 'a star that does not stand first means nothing' }]])
  })

  it('comes to its end when a word says a minus and no number', () => {
    expect(textOf('a\\bin-b')).toEqual([['', { text: 'a-b' }]])
    expect(read(written('{\\rtf1\\bin-}'))).toEqual([{ name: '', contents: [{ text: '-' }] }])
    expect(() => read(written('{\\rtf1\\bin-'))).toThrow(damaged)
  })

  it('leaves out a word that no program knows, also when it is called like something that JavaScript has, and a level below all others', () => {
    expect(textOf('a\\constructor b\\valueOf c\\outlinelevel-3 d\\par e')).toEqual([['', { text: 'abcd\ne' }]])
  })

  it('that is broken says so: without its last bracket, with a picture that is longer than the file, or with brackets without end', () => {
    for (const body of ['{\\rtf1 half', '{\\rtf1 a{\\pict\\bin99999999 }b}', `{\\rtf1${'{'.repeat(20_000)}${'}'.repeat(20_001)}`, 'no RTF']) expect(() => read(written(body)), body.slice(0, 30)).toThrow(damaged)
    expect(readBroken(fixture('note-textutil.rtf'), read)).toContain('damaged')
  })
})
