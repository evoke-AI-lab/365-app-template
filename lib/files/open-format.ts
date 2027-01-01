import type { Moment } from './moment'
import { isUnit } from './number-format'
import type { XmlToken } from './xml'

/** What the parts of a date or a time are called in its format. */
const PARTS = new Map<string, Exclude<keyof Moment, 'places' | 'length'>>([
  ['year', 'year'], ['quarter', 'quarter'], ['month', 'month'], ['day-of-week', 'weekday'], ['day', 'day'], ['hours', 'time'], ['minutes', 'time'], ['seconds', 'time'],
])
/** A style can take its format from another one, and that from a third. Nobody makes more steps than this. */
const MOST_STEPS = 10

type Style = { format?: string; parent?: string }

/** What the cells of an OpenDocument spreadsheet show of a date or a time, or that they have a unit, by the names of their styles. */
export class OpenFormats {
  private readonly formats = new Map<string, Moment | 'unit'>()
  private readonly styles = new Map<string, Style>()
  private format: Moment | null = null
  private isLength = false
  private ofNumbers = '' // the format of a number that is open

  take(token: XmlToken): void {
    if (token.kind === 'text') {
      if (this.ofNumbers && token.inside === 'text' && isUnit(token.text)) this.formats.set(this.ofNumbers, 'unit')
      return
    }
    const { name } = token
    const isFormat = name === 'date-style' || name === 'time-style'
    if (token.kind === 'close') {
      if (isFormat) this.format = null
      else if (name === 'number-style') this.ofNumbers = ''
      return
    }
    const { attributes } = token
    if (isFormat) {
      this.format = {}
      this.isLength = attributes['number:truncate-on-overflow'] === 'false' // 36 hours are not 12 hours of the next day
      this.formats.set(attributes['style:name'] ?? '', this.format)
    } else if (name === 'number-style') this.ofNumbers = attributes['style:name'] ?? ''
    else if (name === 'style' && attributes['style:family'] === 'table-cell') {
      this.styles.set(attributes['style:name'] ?? '', { format: attributes['style:data-style-name'], parent: attributes['style:parent-style-name'] })
    } else if (this.format) this.add(this.format, name, attributes)
  }

  private add(format: Moment, name: string, attributes: Record<string, string>): void {
    const part = PARTS.get(name)
    if (!part) return
    format[part] = true
    if (name === 'seconds') format.places = Number(attributes['number:decimal-places']) || 0
    if (this.isLength && part === 'time') format.length = name === 'seconds' ? 'h:mm:ss' : (format.length ?? 'h:mm')
  }

  /** What a cell of this style shows. Undefined when its style says nothing of it. */
  of(style: string | undefined): Moment | 'unit' | undefined {
    for (let n = 0; style !== undefined && n < MOST_STEPS; n++) {
      const { format, parent }: Style = this.styles.get(style) ?? {}
      if (format !== undefined) return this.formats.get(format)
      style = parent
    }
    return undefined
  }
}
