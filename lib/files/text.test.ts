import { describe, expect, it } from 'vitest'
import { decodeText } from './text'

describe('decodeText', () => {
  it('reads UTF-8, with and without its mark, and UTF-16', () => {
    expect(decodeText(new TextEncoder().encode('姓名,分數'))).toBe('姓名,分數')
    expect(decodeText(Uint8Array.of(0xef, 0xbb, 0xbf, 0x41))).toBe('A')
    expect(decodeText(Uint8Array.of(0xff, 0xfe, 0x2d, 0x4e, 0x41, 0))).toBe('中A')
    expect(decodeText(Uint8Array.of(0xfe, 0xff, 0x4e, 0x2d))).toBe('中')
  })

  it('reads Big5, as Excel in Hong Kong writes a CSV, and the simplified GB 18030', () => {
    expect(decodeText(Uint8Array.of(0xa7, 0xda, 0xad, 0xcc, 0xaa, 0xba, 0xbe, 0xc7, 0xae, 0xd5))).toBe('我們的學校')
    expect(decodeText(Uint8Array.of(0xce, 0xd2, 0xc3, 0xc7, 0xb5, 0xc4, 0xd1, 0xa7, 0xd0, 0xa3))).toBe('我们的学校')
  })

  it('gives what can be read of a text with a broken byte', () => {
    expect(decodeText(Uint8Array.of(0x41, 0xe4, 0x0a))).toBe('A\ufffd\n')
  })
})
