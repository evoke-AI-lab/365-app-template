import { describe, expect, it } from 'vitest'
import { textOf } from './pdf'

describe('the text of a page', () => {
  it('has the ends of its lines, and nothing of the marks between them', () => {
    expect(textOf([{ str: '第一', hasEOL: false }, { str: '課', hasEOL: true }, { type: 'beginMarkedContent' }, { str: 'Forces', hasEOL: true }])).toBe('第一課\nForces')
    expect(textOf([])).toBe('')
  })
})
