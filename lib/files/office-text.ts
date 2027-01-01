import type { Allowance } from './allowance'
import { Lines } from './lines'
import { HiddenText } from './office-hidden'
import type { OfficePackage } from './office-package'
import type { Content } from './section'
import { inFont, symbolOf } from './symbol-font'
import { tokensOf } from './xml'

/** Its text is not on the page: a copy for older programs of what came just before, the stops of the tabulator, and a look that somebody changed. */
const NOT_SHOWN = new Set(['Fallback', 'tabs', 'pPrChange', 'rPrChange'])
const HEADING = /^Heading[1-6]$/i

/**
 * The text and the pictures of one part: the body of a Word document, a slide, or what lies on an Excel sheet. The cells of a
 * table are apart by a tab. A chart or a diagram is a part of its own, and stands here with its words and numbers. `hiding` knows
 * what of a Word document is hidden.
 */
export function contentsOf(file: OfficePackage, path: string, allowed: Allowance, hiding = new HiddenText(new Map())): Content[] {
  const named = file.named(path)
  const contents: Content[] = []
  let lines = new Lines(allowed)
  let cells = 0
  let hidden = 0
  const flush = () => {
    const text = lines.whole()
    if (text) contents.push({ text })
    lines = new Lines(allowed)
  }

  for (const token of tokensOf(file.xml(path))) {
    if (!hidden) hiding.take(token)
    if (token.kind === 'text') {
      if (token.inside === 't' && !hidden && !hiding.isHidden) lines.add(inFont(hiding.font, token.text))
      continue
    }
    if (NOT_SHOWN.has(token.name)) {
      hidden += token.kind === 'open' ? 1 : -1
      continue
    }
    if (hidden) continue
    if (token.kind === 'close') {
      if (token.name === 'tc') cells--
      if (hiding.isHidden) continue
      if (token.name === 'tc') lines.endCell()
      else if (token.name === 'p' && cells) lines.endInCell()
      else if (token.name === 'p' || token.name === 'tr') lines.end()
      continue
    }
    const { name, attributes } = token
    if (name === 'tc') cells++
    else if (hiding.isHidden) continue
    else if (name === 'tab') lines.add('\t')
    else if (name === 'br' || name === 'cr') lines.add('\n')
    else if (name === 'sym' && attributes['w:char']) lines.add(symbolOf(attributes['w:font'] ?? '', parseInt(attributes['w:char'], 16) || 0))
    else if (name === 'pStyle' && HEADING.test(attributes['w:val'] ?? '')) lines.add(`${'#'.repeat(Number(attributes['w:val'].at(-1)))} `)
    else if (name === 'blip' || name === 'imagedata') {
      const picture = named.get(attributes['r:embed'] ?? attributes['r:id'] ?? '')
      if (!picture) continue
      flush()
      contents.push({ picture })
    } else if (name === 'chart' || name === 'relIds') {
      const words = chartText(file.xml(named.get(attributes['r:id'] ?? attributes['r:dm'] ?? '') ?? ''))
      if (words) lines.add(`\n[${name === 'chart' ? 'Chart' : 'Diagram'}: ${words}]\n`)
    }
  }
  flush()
  return contents
}

/** The words and numbers of a chart or a diagram, each series on a line. */
function chartText(xml: string): string {
  let line: string[] = []
  const lines: string[][] = [line]
  for (const token of tokensOf(xml)) {
    if (token.kind !== 'text') {
      if (token.name === 'ser') lines.push((line = []))
    } else if ((token.inside === 'v' || token.inside === 't') && token.text.trim()) line.push(token.text.trim())
  }
  return lines.filter((l) => l.length > 0).map((l) => l.join(' | ')).join('\n')
}
