import { describe, expect, it } from 'vitest'
import { textAllowance } from './allowance'
import { DAY_0, lineTable, shownBy, shownNumber, tableText } from './table'

describe('a table for the AI', () => {
  it('has the letters of the columns, and only the rows with something in them', () => {
    const cells: string[] = []
    cells[27] = 'x'
    const [letters, ...rows] = tableText([{ number: '2', cells: ['a', '', 'c'] }, { number: '3', cells: [] }, { number: '9', cells }], textAllowance()).split('\n')
    expect(letters.split('\t').slice(24)).toEqual(['X', 'Y', 'Z', 'AA', 'AB'])
    expect(rows).toEqual(['2\ta\t\tc', `9${'\t'.repeat(28)}x`])
    expect(tableText([], textAllowance())).toBe('')
  })

  const tooLong = expect.objectContaining({ why: 'tooLong' })

  it('is refused when a small file says one long text so often that no browser has room for it, also in many small tables', () => {
    const rows = Array.from({ length: 30 }, (_, n) => ({ number: String(n), cells: ['x'.repeat(1_000_000)] }))
    const allowed = textAllowance()
    expect(tableText(rows, allowed)).toHaveLength(30_000_112)
    expect(() => tableText(rows, allowed)).toThrow(tooLong)
  })

  it('counts a column with nothing in it, because the AI gets a tab for it', () => {
    const wide: string[] = []
    wide[1_000_000] = 'x'
    expect(() => tableText(Array.from({ length: 60 }, (_, n) => ({ number: String(n), cells: wide })), textAllowance())).toThrow(tooLong)
    expect(() => lineTable({ rows: Array.from({ length: 60 }, () => ({ number: '', cells: [] })), columns: 1_000_000 }, textAllowance())).toThrow(tooLong)
  })
})

describe('a number in a cell', () => {
  it('is a date, a time or a percentage when its format says so, and not for a letter in quotes', () => {
    expect(['yyyy/m/d', 'mmm', '[h]:mm', 'mm:ss', '0.0%', '#,##0', '0 "days"', '[Magenta]0.00', 'General'].map(shownBy))
      .toEqual(['date', 'date', 'time', 'time', 'percent', null, null, null, null])
  })

  it('is as it stands when its format is longer than any, which would take a minute to understand', () => {
    expect(shownBy('['.repeat(65_000))).toBeNull()
    expect(shownBy(`"${'x'.repeat(250)}"yyyy`)).toBeNull()
  })

  it('that no calendar has stays a number', () => {
    expect([shownNumber(1e12, 'date', DAY_0), shownNumber(0.1 + 0.2, null, DAY_0)]).toEqual(['1000000000000', '0.3'])
  })
})
