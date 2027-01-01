import type { Allowance } from './allowance'
import { Lines } from './lines'
import type { OfficePackage } from './office-package'
import type { Content } from './section'
import { tokensOf } from './xml'

/** Its text is not on the page: a copy for older programs of what came just before, and the stops of the tabulator. */
const NOT_SHOWN = new Set(['Fallback', 'tabs'])
const HEADING = /^Heading[1-6]$/i

/**
 * The text and the pictures of one part: the body of a Word document, a slide, or what lies on an Excel sheet. The cells of a
 * table are apart by a tab. A chart or a diagram is a part of its own, and stands here with its words and numbers.
 */
export function contentsOf(file: OfficePackage, path: string, allowed: Allowance): Content[] {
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
    if (token.kind === 'text') {
      if (token.inside === 't' && !hidden) lines.add(token.text)
      continue
    }
    if (NOT_SHOWN.has(token.name)) {
      hidden += token.kind === 'open' ? 1 : -1
      continue
    }
    if (hidden) continue
    if (token.kind === 'close') {
      if (token.name === 'p' && cells) lines.endInCell()
      else if (token.name === 'p' || token.name === 'tr') lines.end()
      else if (token.name === 'tc') {
        cells--
        lines.endCell()
      }
      continue
    }
    const { name, attributes } = token
    if (name === 'tab') lines.add('\t')
    else if (name === 'br' || name === 'cr') lines.add('\n')
    else if (name === 'tc') cells++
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
