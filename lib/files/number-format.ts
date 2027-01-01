import { lengthText, momentText, type Moment } from './moment'

/** What a number in a cell of Excel stands for, which its format says and not the number. With a unit it is a number like any other, but something stands beside it. */
export type Shown = Moment | 'percent' | 'unit' | null

const DAY_MS = 86_400_000
/** Excel takes no number format that is longer. */
const LONGEST_FORMAT = 255
/** Day 0 of Excel's calendar, and the one of files that began on an old Mac. */
export const DAY_0 = Date.UTC(1899, 11, 30), DAY_0_MAC = Date.UTC(1904, 0, 1)
/** Excel has a 29 February 1900, which nobody had. So its days before that one are a day later than `DAY_0` says. */
const NO_SUCH_DAY = 60

/** What a number format of the file's own shows. */
export function shownBy(code: string): Shown {
  if (code.length > LONGEST_FORMAT) return null
  // There can be one format for what is more than nothing, and others for what is less, and for nothing.
  for (const part of partsOf(code)) {
    const plain = withoutTexts(part)
    if (/[a-z0#?%]/.test(plain)) return momentOf(plain) ?? (plain.includes('%') ? 'percent' : hasUnit(part, plain) ? 'unit' : null)
  }
  return null
}

/** The parts of a format, which a semicolon keeps apart where it is no text. */
function partsOf(code: string): string[] {
  const parts = ['']
  for (const [some] of code.matchAll(/"[^"]*"|[\\_*][^]|\[[^\]]*\]|[^]/g)) {
    if (some === ';') parts.push('')
    else parts[parts.length - 1] += some
  }
  return parts
}

/**
 * What is in quotes is only text, what comes after `\`, `_` or `*` is one letter or its room, and what is in brackets is a colour or a
 * country, unless it counts hours: `[h]:mm`. Each leaves a space, or `dddd\ d`, a weekday and a day, would be five letters of one kind.
 */
const withoutTexts = (part: string) => part.replace(/"[^"]*"|[\\_*][^]|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, ' ').toLowerCase()

/** What makes a text beside a number its unit: a letter or the sign of a currency, and not a bracket or a space. */
export const isUnit = (text: string) => /[\p{L}\p{Sc}]/u.test(text)

/** Whether a word or a currency stands beside the number, as in `"HK$"0.00`, `[$€-407]0` or `0"元"`. */
function hasUnit(part: string, plain: string): boolean {
  const texts = [...part.matchAll(/"([^"]*)"|\\([^])|\[\$([^\]-]*)/g)].flatMap(([, ...found]) => found).join('')
  return isUnit(texts) || /\p{Sc}/u.test(plain)
}

/** What a format shows of a date or a time. Null when it is one of a number. */
function momentOf(format: string): Moment | null {
  const places = /s\]?\.(0+)/.exec(format)?.[1].length
  const letters = format.replace(/general|am\/pm|a\/p|e[+-]/g, '').replace(/(s\]?)\.0+/, '$1')
  if (/[#?%]/.test(letters) || (letters.includes('0') && !/[ymdh]/.test(letters))) return null
  const time = /[hs]/.test(letters)
  if (/\[[hms]+\]/.test(letters)) return { length: letters.includes('s') ? 'h:mm:ss' : 'h:mm', places }
  const date = letters.replace(/h+[^a-z]*m+|m+[^a-z]*s/g, '') // beside an hour or a second, `m` is the minute
  const shown = { year: /[ye]/.test(date), month: date.includes('m'), weekday: /ddd|aaa/.test(date), day: /(^|[^d])dd?(?!d)/.test(date), time, places }
  return Object.values(shown).some((has) => has === true) ? shown : null
}

/**
 * The number formats that Excel does not write down in a file, because each program knows them. Those from 27 on are of Chinese,
 * Japanese and Korean, and a file does not say which. They are the ones of traditional Chinese here. There 34, 35, 52, 53, 55 and 56
 * are a time; elsewhere some of them are a date. So the number decides: a whole one has no time, and one below 1 has no day.
 */
export const KNOWN_FORMATS = new Map<number, Shown>(Object.entries({
  '0%': [9, 10], '"$"0': [5, 6, 7, 8, 42, 44],
  'yyyy/m/d': [14, 15, 27, 28, 29, 30, 31, 36, 50, 51, 54, 57, 58],
  'd-mmm': [16], 'mmm-yy': [17],
  'h:mm': [18, 19, 20, 21, 32, 33, 45],
  'yyyy/m/d h:mm': [22, 34, 35, 52, 53, 55, 56],
  '[h]:mm:ss': [46], 'mm:ss.0': [47],
}).flatMap(([code, ids]) => ids.map((id): [number, Shown] => [id, shownBy(code)])))

/** A number as Excel shows it, as nearly as it matters: a date is a number in the file, and so is a percentage. */
export function shownNumber(number: number, shown: Shown, day0: number): string {
  if (shown === 'percent') return percent(number)
  const moment = shown === null || shown === 'unit' ? '' : shown.length ? lengthText(number * DAY_MS, shown) : dayText(number, shown, day0)
  return moment || String(Number(number.toPrecision(15))) // 0.1 + 0.2 is 0.30000000000000004 in the file, and 0.3 in Excel
}

/** Empty when the number is no day of the calendar. */
function dayText(number: number, shown: Moment, day0: number): string {
  if (day0 === DAY_0_MAC || number >= NO_SUCH_DAY) return momentText(day0 + number * DAY_MS, shown)
  if (number >= 1) return momentText(day0 + (number + 1) * DAY_MS, shown)
  return shown.time && number >= 0 ? momentText(number * DAY_MS, { time: true, places: shown.places }) : ''
}

export const percent = (number: number) => `${Number((number * 100).toPrecision(12))}%`
