import { describe, expect, it, vi } from 'vitest'
import { DAY_0, DAY_0_MAC, KNOWN_FORMATS, partsOf, shownBy, shownNumber } from './number-format'

const shown = (number: number, code: string, day0 = DAY_0) => shownNumber(number, shownBy(code), day0)
/** 31 December 2026, half past nine in the morning. */
const AT = 46387 + 9.5 / 24

describe('a number in a cell of Excel', () => {
  it('is a date or a time as far as its format shows one, and not for a letter in quotes', () => {
    expect(Object.fromEntries([
      'yyyy/m/d', '[$-404]e"年"m"月"d"日";@', 'yyyy"年"m"月"', 'mmm-yy', 'yyyy', 'mmmm', 'd-mmm', 'dddd', '[$-404]aaaa;@', 'm/d/yy h:mm AM/PM;@', 'h:mm', 'hh"時"mm"分"', 'mm:ss.0',
    ].map((code) => [code, shown(AT, code)]))).toEqual({
      'yyyy/m/d': '2026-12-31', '[$-404]e"年"m"月"d"日";@': '2026-12-31', 'yyyy"年"m"月"': '2026-12', 'mmm-yy': '2026-12', yyyy: '2026', mmmm: 'December', 'd-mmm': '31 December',
      dddd: 'Thursday', '[$-404]aaaa;@': 'Thursday', 'm/d/yy h:mm AM/PM;@': '2026-12-31 09:30', 'h:mm': '09:30', 'hh"時"mm"分"': '09:30', 'mm:ss.0': '09:30:00',
    })
  })

  it('has its day also where the format has the weekday beside it, with only a text between the two', () => {
    expect(['[$-809]dddd\\,\\ d\\ mmmm\\ yyyy;@', 'yyyy"年"m"月"d"日"\\ dddd', 'yyyy/m/d\\ ddd', 'mm/dd\\ ddd', 'hh:mm\\ mm/dd/yyyy'].map((code) => shown(AT, code)))
      .toEqual(['2026-12-31', '2026-12-31', '2026-12-31', 'Thursday 31 December', '2026-12-31 09:30'])
  })

  it('is a length of time when its format counts more than 24 hours', () => {
    expect(['[h]:mm', '[h]:mm:ss', '[mm]:ss.00', '[h]:mm;@'].map((code) => shown(36.5 / 24, code))).toEqual(['36:30', '36:30:00', '36:30:00', '36:30'])
    expect([shown(-1.5 / 24, '[h]:mm'), shown(12.34 / 86_400, '[mm]:ss.00')]).toEqual(['-01:30', '00:00:12.34'])
  })

  it('is a percentage, or as it stands', () => {
    expect(shown(0.075, '0.0%')).toBe('7.5%')
    for (const code of ['#,##0', '0 "days"', '[Magenta]0.00', 'General', 'General;[Red]-General', '0.00E+00', 'US$#,##0', '_($* #,##0.00_)', '@', ';;;', '# ?/?']) {
      expect(shown(0.1 + 0.2, code), code).toBe('0.3')
    }
  })

  it('has a unit when its format puts a word or a currency beside it, and not for a bracket, a space or a colour', () => {
    for (const code of ['"HK$"#,##0.00', '[$HK$-C04]#,##0.00', '[$€-407] 0', '$0', 'US$#,##0', '0"元"', '0 "days"', '0\\k\\g', '_($* #,##0.00_)']) expect(shownBy(code), code).toBe('unit')
    for (const code of ['#,##0', '[Red]0.0', '(0)', '0" "', '"("0")"', '0;"day"', '[$-404]0', '0.00E+00', 'General', '@', '# ?/?']) expect(shownBy(code), code).toBeNull()
    expect([5, 6, 7, 8, 42, 44].map((id) => KNOWN_FORMATS.get(id))).toEqual(Array(6).fill('unit'))
    expect([1, 2, 3, 4, 37, 41, 43, 48, 49].map((id) => KNOWN_FORMATS.get(id) ?? null)).toEqual(Array(9).fill(null))
  })

  it('is as it stands when its format is longer than any, which would take a minute to understand', () => {
    expect(shownBy('['.repeat(65_000))).toBeNull()
    expect(shownBy(`"${'x'.repeat(250)}"yyyy`)).toBeNull()
  })

  it('is understood in one walk through its format, because a small file can have half a million of the longest', () => {
    /** How many letters are looked at: each that is taken from the format, and the whole text that an expression is given, each time. */
    const looksAt = (code: string) => {
      let taken = 0
      const letters = function* () {
        for (const letter of code) {
          taken++
          yield letter
        }
      }
      const searches = vi.spyOn(RegExp.prototype, 'exec') // every other way to use an expression comes to this one
      partsOf(letters())
      const given = searches.mock.calls.reduce((sum, [text]) => sum + text.length, 0)
      searches.mockRestore()
      return taken + given
    }
    // An expression that is given the whole format once makes it twice its length, and one that goes on from each letter the square of it.
    for (const some of ['[', '"', '[h', '[$', '\\', 'm', 'h:', 'm:', 's.0', ';', '[h]', '[Red]', '[$-404]', '"m"']) {
      for (const length of [120, 240]) expect(looksAt(some.repeat(length).slice(0, length)), `${some} ${length}`).toBeLessThan(2 * length)
    }
  })

  it('counts the days as Excel does, which has a 29 February 1900, and stays a number when it is no day', () => {
    const days = (day0: number, ...numbers: number[]) => numbers.map((number) => shown(number, 'yyyy/m/d', day0))
    expect(days(DAY_0, 1, 59, 61, 2_958_465)).toEqual(['1900-01-01', '1900-02-28', '1900-03-01', '9999-12-31'])
    expect(days(DAY_0, 0, 0.375, -5, 2_958_466, 1e12)).toEqual(['0', '0.375', '-5', '2958466', '1000000000000'])
    expect(days(DAY_0_MAC, 0, 59)).toEqual(['1904-01-01', '1904-02-29'])
    expect(shown(0.375, 'yyyy/m/d h:mm')).toBe('09:00')
  })

  it('has the formats that a Chinese Excel does not write down, which are dates and times too', () => {
    const known = (id: number, number: number) => shownNumber(number, KNOWN_FORMATS.get(id) ?? null, DAY_0)
    for (const id of [14, 15, 22, 27, 28, 29, 30, 31, 36, 50, 51, 54, 57, 58]) expect(known(id, 46387), String(id)).toBe('2026-12-31')
    for (const id of [18, 20, 32]) expect(known(id, 0.375), String(id)).toBe('09:00')
    for (const id of [19, 21, 33, 45, 47]) expect(known(id, 0.375), String(id)).toBe('09:00:00')
    // A time in traditional Chinese, and some of them a date in simplified Chinese, Japanese or Korean.
    for (const id of [34, 52, 55]) expect([known(id, 46387), known(id, 0.375)], String(id)).toEqual(['2026-12-31', '09:00'])
    for (const id of [35, 53, 56]) expect([known(id, 46387), known(id, 0.375)], String(id)).toEqual(['2026-12-31', '09:00:00'])
    expect([known(16, 46387), known(17, 46387), known(46, 1.5), known(9, 0.5), known(10, 0.125), known(2, 1.5)]).toEqual(['31 December', '2026-12', '36:00:00', '50%', '12.5%', '1.5'])
  })
})
