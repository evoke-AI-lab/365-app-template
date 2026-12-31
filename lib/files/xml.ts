/**
 * What comes next in an XML text. `name` is without its prefix (`w:p` is `p`), and the names of
 * `attributes` are whole. `<w:p/>` opens and closes, and `inside` is the name of what stands around a text.
 */
export type XmlToken =
  | { kind: 'open'; name: string; attributes: Record<string, string> }
  | { kind: 'close'; name: string }
  | { kind: 'text'; text: string; inside: string }

const TOKEN = /<!--(?:[^]*?-->|[^]*)|<!\[CDATA\[([^]*?)(?:\]\]>|$)|<[?!][^>]*(?:>|$)|<\/([^\s<>]+)\s*>|<([^\s/<>]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const local = (name: string) => name.slice(name.indexOf(':') + 1)

function unescaped(s: string): string {
  return s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex?: string, decimal?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all
    const code = hex ? parseInt(hex, 16) : Number(decimal)
    return code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}

/** The tokens of the XML in an Office file, which a program wrote. Not for other XML: it checks nothing, and knows no DTD. */
export function* tokensOf(xml: string): Generator<XmlToken> {
  const open: string[] = []
  for (const [, cdata, closed, opened, attributes, slash, text] of xml.matchAll(TOKEN)) {
    if (opened) {
      const found = [...attributes.matchAll(ATTRIBUTE)].map(([, name, double, single]) => [name, unescaped(double ?? single)])
      yield { kind: 'open', name: local(opened), attributes: Object.fromEntries(found) }
      if (slash) yield { kind: 'close', name: local(opened) }
      else open.push(local(opened))
    } else if (closed) {
      open.pop()
      yield { kind: 'close', name: local(closed) }
    } else if (cdata || text) yield { kind: 'text', text: cdata || unescaped(text), inside: open.at(-1) ?? '' }
  }
}
