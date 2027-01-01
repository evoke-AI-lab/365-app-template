/**
 * What a format shows of a moment. A file has every moment whole, also where somebody chose only a month or only an hour. So the AI
 * gets what a reader of the page sees, and no day and no year that nobody chose.
 */
export type Moment = {
  year?: boolean
  quarter?: boolean
  month?: boolean
  weekday?: boolean
  day?: boolean
  time?: Clock
  /** So many digits after the seconds, for the results of a race. */
  places?: number
  /** It is no time of the day but a length of time, such as 36:30 hours. */
  length?: Clock
}

/** With seconds or without. An hour that stands alone has its minutes too, and minutes their hour, or nobody knows what the number is. */
export type Clock = 'h:mm' | 'h:mm:ss'

/** What is shown of a moment whose format is not known. */
export const WHOLE: Moment = { year: true, month: true, day: true, time: 'h:mm:ss' }

const MONTHS = Array.from({ length: 12 }, (_, n) => nameOf(Date.UTC(2026, n), 'month'))
const WEEKDAYS = Array.from({ length: 7 }, (_, n) => nameOf(Date.UTC(2026, 1, 1 + n), 'weekday')) // 1 February 2026 is a Sunday

/** `2026-12-31`, `2026-12`, `Q1 2026`, `31 December`, `09:00` or `09:00:00`: as much as `shows` says. Empty when no calendar has the moment. */
export function momentText(ms: number, shows: Moment): string {
  const at = new Date(rounded(ms, shows.places))
  if (Number.isNaN(at.getTime())) return ''
  const [date, time] = at.toISOString().split('T')
  if (!/^\d{4}-/.test(date)) return ''
  const day = dateText(at, date, shows)
  if (!shows.time) return day
  const clock = shows.time === 'h:mm' ? time.slice(0, 5) : `${time.slice(0, 8)}${time.slice(8, 12).replace(/\.?0+$/, '')}`
  return day && /^[0:]+$/.test(clock) ? day : `${day} ${clock}`.trimStart()
}

function dateText(at: Date, iso: string, { year, quarter, month, weekday, day }: Moment): string {
  const words = year && month
    ? [iso.slice(0, day ? 10 : 7)]
    : [weekday && WEEKDAYS[at.getUTCDay()], day && at.getUTCDate(), month && MONTHS[at.getUTCMonth()], year && iso.slice(0, 4)]
  return [quarter && `Q${Math.floor(at.getUTCMonth() / 3) + 1}`, ...words].filter(Boolean).join(' ')
}

/** `36:30` or `36:30:00`, and the parts of a second when there are any. */
export function lengthText(ms: number, { length, places }: Moment): string {
  const all = rounded(Math.abs(ms), places)
  const parts = [all / 3_600_000, (all / 60_000) % 60, (all / 1000) % 60].map((part) => String(Math.floor(part)).padStart(2, '0'))
  const isLong = length !== 'h:mm'
  const rest = isLong && all % 1000 ? `.${String(all % 1000).padStart(3, '0').replace(/0+$/, '')}` : ''
  return `${ms < 0 ? '-' : ''}${parts.slice(0, isLong ? 3 : 2).join(':')}${rest}`
}

function rounded(ms: number, places = 0): number {
  const unit = 10 ** Math.max(0, 3 - places)
  return Math.round(ms / unit) * unit
}

function nameOf(ms: number, what: 'month' | 'weekday'): string {
  return new Date(ms).toLocaleString('en', { [what]: 'long', timeZone: 'UTC' })
}
