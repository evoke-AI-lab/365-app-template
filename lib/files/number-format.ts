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
  for (const { signs, texts } of partsOf(code)) {
    // A word or a currency can stand beside the number, as in `"HK$"0.00`, `[$€-407]0` or `0"元"`.
    if (/[a-z0#?%]/.test(signs)) return momentOf(signs) ?? (signs.includes('%') ? 'percent' : isUnit(texts) || /\p{Sc}/u.test(signs) ? 'unit' : null)
  }
  return null
}

/** One part of a format: the signs that stand for something, in small letters, and the texts beside them. */
type Part = { signs: string; texts: string }

/**
 * The parts of a format, which a semicolon keeps apart where it is no text. What is in quotes is only text, what comes after `\`, `_` or
 * `*` is one letter or its room, and what is in brackets is a currency, a colour or a country, unless it counts hours: `[h]:mm`. Each
 * leaves a space, or `dddd\ d`, a weekday and a day, would be five letters of one kind. It looks at each letter once: a small file can
 * have half a million formats, and one of 255 brackets that are never closed is searched for long from each of them.
 */
export function partsOf(code: Iterable<string>): Part[] {
  const parts: Part[] = [{ signs: '', texts: '' }]
  let inside = '' // the sign with which what is no sign has begun
  let bracket = ''
  for (const c of code) {
    const part = parts.at(-1)!
    if (inside === '"' && c !== '"') part.texts += c
    else if (inside === '[' && c !== ']') bracket += c
    else if (inside === '[') {
      if (/^(h+|m+|s+)$/i.test(bracket)) part.signs += `[${bracket.toLowerCase()}]`
      else if (bracket.startsWith('$')) part.texts += bracket.slice(1).split('-')[0]
      inside = bracket = ''
    } else if (inside) {
      if (inside === '\\') part.texts += c
      inside = ''
    } else if ('"[\\_*'.includes(c)) {
      part.signs += ' '
      inside = c
    } else if (c === ';') parts.push({ signs: '', texts: '' })
    else part.signs += c.toLowerCase()
  }
  return parts
}

/** What makes a text beside a number its unit: a letter or the sign of a currency, and not a bracket or a space. */
export const isUnit = (text: string) => /[\p{L}\p{Sc}]/u.test(text)

/** What the signs of a format show of a date or a time. Null when they are those of a number. */
function momentOf(signs: string): Moment | null {
  const places = /s\]?\.(0+)/.exec(signs)?.[1].length
  const letters = signs.replace(/general|am\/pm|a\/p|e[+-]/g, ' ').replace(/(s\]?)\.0+/, '$1')
  if (/[#?%]/.test(letters) || (letters.includes('0') && !/[ymdh]/.test(letters))) return null
  const time = letters.includes('s') ? 'h:mm:ss' : letters.includes('h') ? 'h:mm' : undefined
  if (/\[[hms]+\]/.test(letters)) return { length: time ?? 'h:mm', places }
  const runs = letters.match(/([a-z])\1*/g) ?? []
  const has = (some: RegExp) => runs.some((run) => some.test(run))
  const month = runs.some((run, n) => run[0] === 'm' && runs[n - 1]?.[0] !== 'h' && runs[n + 1]?.[0] !== 's') // beside an hour or a second it is the minute
  const shown: Moment = { year: has(/^[ye]/), month, weekday: has(/^(ddd|aaa)/), day: has(/^dd?$/), time, places }
  return Object.values(shown).some(Boolean) ? shown : null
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
  'h:mm': [18, 20, 32], 'h:mm:ss': [19, 21, 33, 45],
  'yyyy/m/d h:mm': [22, 34, 52, 55], 'yyyy/m/d h:mm:ss': [35, 53, 56],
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
  return shown.time && number >= 0 ? momentText(number * DAY_MS, { time: shown.time, places: shown.places }) : ''
}

export const percent = (number: number) => `${Number((number * 100).toPrecision(12))}%`
