import { describe, expect, it } from 'vitest'
import { textAllowance } from './allowance'
import { Lines } from './lines'

describe('the lines of a document', () => {
  it('have the cells of a row apart by a tab, and the paragraphs of a cell by a space', () => {
    const lines = new Lines(textAllowance())
    for (const some of ['one', 'two']) {
      lines.add(some)
      lines.endInCell()
    }
    lines.endCell()
    lines.endCell()
    lines.add('three')
    lines.endCell()
    lines.end()
    lines.add(' Title ')
    lines.end(2)
    lines.add('end')
    expect(lines.whole()).toBe('one two\t\tthree\t\n## Title\nend')
  })

  // The result is the same when each cell goes through the whole row again, which takes 12 seconds. So only Vitest's limit of 5 holds this.
  it('take a row of half a million cells, and a paragraph that begins with as many spaces', () => {
    const lines = new Lines(textAllowance())
    for (let n = 0; n < 500_000; n++) lines.endCell()
    lines.end()
    for (let n = 0; n < 500_000 && !lines.hasBegun(); n++) lines.add(' ')
    lines.add('x')
    expect(lines.hasBegun()).toBe(true)
    expect(lines.whole()).toBe('x')
  })
})
