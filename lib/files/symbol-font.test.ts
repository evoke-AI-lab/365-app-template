import { describe, expect, it } from 'vitest'
import { inFont, symbolOf, symbolOfField, withoutPrivate } from './symbol-font'

describe('a symbol', () => {
  it('of the font Symbol is the character that stands there, by its number in the font or in Unicode', () => {
    expect([0x57, 0xf057, 0xf0a3, 0xf0d6, 0xf0e5, 0xf0f2, 0xf0fe].map((number) => symbolOf('Symbol', number)).join('')).toBe('ΩΩ≤√∑∫⎭')
    expect(inFont('Symbol', 'a\uf062 = 3中')).toBe('αβ = 3中')
  })

  it('of another font with pictures is known when a teacher uses it, and is otherwise marked as one that says nothing', () => {
    expect(inFont('Wingdings', '\uf0fc\uf0fb \uf021')).toBe('✓✗ \ufffd')
    expect([symbolOf('Webdings', 0xf061), symbolOf('Wingdings 2', 0x50), symbolOf('Some Font', 0xf061), symbolOf('Symbol', 0x7f)]).toEqual(Array(4).fill('\ufffd'))
  })

  it('of a font with letters is that letter', () => {
    expect([symbolOf('Times New Roman', 0x2022), inFont('Arial', 'a\uf061')]).toEqual(['•', 'a\uf061'])
    expect(withoutPrivate('a\uf061 \ue000')).toBe('a\ufffd \ue000')
  })

  it('may be a field of Word, which says its number and its font', () => {
    expect([' SYMBOL 87 \\f "Symbol" \\s 12 ', 'symbol 0xF0FC \\f "Wingdings"', 'SYMBOL 169 \\f "Arial"', 'SYMBOL 112'].map(symbolOfField)).toEqual(['Ω', '✓', '©', 'π'])
    expect([' PAGE ', 'SYMBOL', 'HYPERLINK "SYMBOL 87"', ''].map(symbolOfField)).toEqual(['', '', '', ''])
  })
})
