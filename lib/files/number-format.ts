import { lengthText, momentText, type Moment } from './moment'

/** What a number in a cell of Excel stands for, which its format says and not the number. */
export type Shown = Moment | 'percent' | null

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
  // What is in quotes is only text, what comes after `\`, `_` or `*` is one letter or its room, and what is in brackets is a colour
  // or a country, unless it counts hours: `[h]:mm`.
  const plain = code.replace(/"[^"]*"|[\\_*].|\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '').toLowerCase()
  // There can be one format for what is more than nothing, and others for what is less, and for nothing.
  const part = plain.split(';').find((some) => /[a-z0#?%]/.test(some)) ?? ''
  if (part.includes('%')) return 'percent'
  const places = /s\]?\.(0+)/.exec(part)?.[1].length
  const letters = part.replace(/general|am\/pm|a\/p|e[+-]/g, '').replace(/(s\]?)\.0+/, '$1')
  if (/[#?]/.test(letters) || (letters.includes('0') && !/[ymdh]/.test(letters))) return null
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
  '0%': [9, 10],
  'yyyy/m/d': [14, 15, 27, 28, 29, 30, 31, 36, 50, 51, 54, 57, 58],
  'd-mmm': [16], 'mmm-yy': [17],
  'h:mm': [18, 19, 20, 21, 32, 33, 45],
  'yyyy/m/d h:mm': [22, 34, 35, 52, 53, 55, 56],
  '[h]:mm:ss': [46], 'mm:ss.0': [47],
}).flatMap(([code, ids]) => ids.map((id): [number, Shown] => [id, shownBy(code)])))

/** A number as Excel shows it, as nearly as it matters: a date is a number in the file, and so is a percentage. */
export function shownNumber(number: number, shown: Shown, day0: number): string {
  if (shown === 'percent') return percent(number)
  // 0.1 + 0.2 is 0.30000000000000004 in the file, and 0.3 in Excel
  return (shown && (shown.length ? lengthText(number * DAY_MS, shown) : dayText(number, shown, day0))) || String(Number(number.toPrecision(15)))
}

/** Empty when the number is no day of the calendar. */
function dayText(number: number, shown: Moment, day0: number): string {
  if (day0 === DAY_0_MAC || number >= NO_SUCH_DAY) return momentText(day0 + number * DAY_MS, shown)
  if (number >= 1) return momentText(day0 + (number + 1) * DAY_MS, shown)
  return shown.time && number >= 0 ? momentText(number * DAY_MS, { time: true, places: shown.places }) : ''
}

export const percent = (number: number) => `${Number((number * 100).toPrecision(12))}%`
