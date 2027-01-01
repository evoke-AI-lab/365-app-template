import { describe, expect, it } from 'vitest'
import { lengthText, momentText, WHOLE } from './moment'

const AT = Date.UTC(2026, 11, 31, 9, 30, 5, 250), MIDNIGHT = Date.UTC(2026, 11, 31)

describe('a moment in a cell', () => {
  it('has no day, no month and no year that its cell does not show, because nobody chose those', () => {
    const year = true, quarter = true, month = true, weekday = true, day = true, time = 'h:mm:ss' as const
    expect([
      WHOLE, { year, month, day }, { year, month }, { year }, { quarter, year }, { month }, { quarter }, { day, month }, { weekday, day, month }, { weekday }, { day }, { time },
      { day, month, time }, {},
    ].map((shows) => momentText(AT, shows))).toEqual([
      '2026-12-31 09:30:05', '2026-12-31', '2026-12', '2026', 'Q4 2026', 'December', 'Q4', '31 December', 'Thursday 31 December', 'Thursday', '31', '09:30:05',
      '31 December 09:30:05', '',
    ])
  })

  it('has no seconds when its cell shows none', () => {
    expect([momentText(AT, { time: 'h:mm' }), momentText(AT, { ...WHOLE, time: 'h:mm' })]).toEqual(['09:30', '2026-12-31 09:30'])
    // Half past nine is 0.3958333333 in a file of Excel, which is a little before it.
    expect(momentText(0.3958333333 * 86_400_000, { time: 'h:mm' })).toBe('09:30')
  })

  it('has no time when it is midnight of a day that is shown, as far as its cell says', () => {
    expect([momentText(MIDNIGHT, WHOLE), momentText(MIDNIGHT, { time: 'h:mm:ss' }), momentText(MIDNIGHT, { time: 'h:mm' })]).toEqual(['2026-12-31', '00:00:00', '00:00'])
    expect(momentText(MIDNIGHT + 30_000, { ...WHOLE, time: 'h:mm' })).toBe('2026-12-31')
  })

  it('has the parts of a second that its cell shows', () => {
    expect([0, 1, 2, 3].map((places) => momentText(AT, { time: 'h:mm:ss', places }))).toEqual(['09:30:05', '09:30:05.3', '09:30:05.25', '09:30:05.25'])
  })

  it('that no calendar has is nothing', () => {
    expect([NaN, 1e18, Date.UTC(10_000, 0), Date.UTC(-1, 0)].map((ms) => momentText(ms, WHOLE))).toEqual(['', '', '', ''])
  })
})

describe('a length of time in a cell', () => {
  it('is no time of the day: it can have more than 24 hours', () => {
    const ms = 36.5 * 3_600_000
    expect([lengthText(ms, { length: 'h:mm' }), lengthText(ms, {}), lengthText(-ms, { length: 'h:mm' })]).toEqual(['36:30', '36:30:00', '-36:30'])
    expect([lengthText(5250, { places: 2 }), lengthText(5250, {}), lengthText(0, { length: 'h:mm' })]).toEqual(['00:00:05.25', '00:00:05', '00:00'])
  })
})
