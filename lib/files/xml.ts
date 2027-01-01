import { FileProblem } from './types'

/**
 * What comes next in an XML text. `name` is without its prefix (`w:p` is `p`), and the names of
 * `attributes` are whole. `<w:p/>` opens and closes, and `inside` is the name of what stands around a text.
 */
export type XmlToken =
  | { kind: 'open'; name: string; attributes: Record<string, string> }
  | { kind: 'close'; name: string }
  | { kind: 'text'; text: string; inside: string }

// No part of a tag goes past the next `<`, which XML allows in none of them. Otherwise each `<` of a broken file is searched to its end.
const TOKEN = /<!--(?:[^]*?-->|[^]*)|<!\[CDATA\[([^]*?)(?:\]\]>|$)|<[?!][^>]*(?:>|$)|<\/([^\s<>]+)\s*>|<([^\s/<>]+)((?:\s+[^\s<=>/]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)/g
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const ENTITIES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]])

/** No program puts so many elements into each other, and each of them takes memory. */
const MOST_DEPTH = 10_000

const local = (name: string) => name.slice(name.indexOf(':') + 1)

function unescaped(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES.get(name) ?? all
    const code = hex ? parseInt(hex, 16) : Number(decimal)
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}

const attributesIn = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(ATTRIBUTE)].map(([, name, double, single]) => [name, unescaped(double ?? single)]))

/** The tokens of the XML in an Office file, which a program wrote. Not for other XML: it checks hardly anything, and knows no DTD. Throws `FileProblem`. */
export function* tokensOf(xml: string): Generator<XmlToken> {
  const open: string[] = []
  for (const [, cdata, closed, opened, attributes, slash, text] of xml.matchAll(TOKEN)) {
    if (opened) {
      yield { kind: 'open', name: local(opened), attributes: attributes ? attributesIn(attributes) : {} }
      if (slash) yield { kind: 'close', name: local(opened) }
      else if (open.push(local(opened)) > MOST_DEPTH) throw new FileProblem('damaged')
    } else if (closed) {
      open.pop()
      yield { kind: 'close', name: local(closed) }
    } else if (cdata || text) yield { kind: 'text', text: cdata || unescaped(text), inside: open.at(-1) ?? '' }
  }
}
