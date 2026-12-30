import type { OfficePackage } from './office-package'
import { tokensOf } from './xml'

/** What a document says, in its order. `picture` is the path of a picture inside the file. */
export type Content = { text: string } | { picture: string }

/** Its text is not on the page: a copy for older programs of what came just before, and the stops of the tabulator. */
const NOT_SHOWN = new Set(['Fallback', 'tabs'])
const HEADING = /^Heading[1-6]$/i

/**
 * The text and the pictures of one part: the body of a Word document, a slide, or what lies on an Excel sheet. The cells of a
 * table are apart by a tab. A chart or a diagram is a part of its own, and stands here with its words and numbers.
 */
export function contentsOf(file: OfficePackage, path: string): Content[] {
  const named = file.named(path)
  const contents: Content[] = []
  let text = ''
  let cells = 0
  let isText = false
  let hidden = 0
  const flush = () => {
    if (text.trim()) contents.push({ text: text.trim() })
    text = ''
  }

  for (const token of tokensOf(file.xml(path))) {
    if (token.kind === 'text') {
      if (isText && !hidden) text += token.text
      continue
    }
    if (NOT_SHOWN.has(token.name)) {
      if (token.kind === 'close') hidden--
      else if (!token.isEmpty) hidden++
      continue
    }
    if (hidden) continue
    if (token.kind === 'close') {
      if (token.name === 't') isText = false
      else if (token.name === 'p') text += cells ? ' ' : '\n'
      else if (token.name === 'tr') text += '\n'
      else if (token.name === 'tc') {
        cells--
        text = `${text.replace(/ $/, '')}\t`
      }
      continue
    }
    const { name, attributes, isEmpty } = token
    if (name === 't') isText = !isEmpty
    else if (name === 'tab') text += '\t'
    else if (name === 'br' || name === 'cr') text += '\n'
    else if (name === 'tc') cells += isEmpty ? 0 : 1
    else if (name === 'pStyle' && HEADING.test(attributes['w:val'] ?? '')) text += `${'#'.repeat(Number(attributes['w:val'].at(-1)))} `
    else if (name === 'blip' || name === 'imagedata') {
      const picture = named.get(attributes['r:embed'] ?? attributes['r:id'] ?? '')
      if (!picture) continue
      flush()
      contents.push({ picture })
    } else if (name === 'chart' || name === 'relIds') {
      const words = chartText(file.xml(named.get(attributes['r:id'] ?? attributes['r:dm'] ?? '') ?? ''))
      if (words) text += `\n[${name === 'chart' ? 'Chart' : 'Diagram'}: ${words}]\n`
    }
  }
  flush()
  return contents
}

/** The words and numbers of a chart or a diagram, each series on a line. */
function chartText(xml: string): string {
  let line: string[] = []
  const lines: string[][] = [line]
  let isText = false
  for (const token of tokensOf(xml)) {
    if (token.kind === 'text') {
      if (isText && token.text.trim()) line.push(token.text.trim())
    } else {
      if (token.name === 'v' || token.name === 't') isText = token.kind === 'open' && !token.isEmpty
      if (token.name === 'ser') lines.push((line = []))
    }
  }
  return lines.filter((l) => l.length > 0).map((l) => l.join(' | ')).join('\n')
}
