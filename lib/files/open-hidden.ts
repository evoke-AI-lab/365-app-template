import { hidesText, type HidingStyle } from './hiding-style'
import { tokensOf, type XmlToken } from './xml'

/** Which elements have a style that can hide their text, and of which family it is. */
const FAMILIES = new Map([['p', 'paragraph'], ['h', 'paragraph'], ['span', 'text']])

const isParagraph = (name: string) => name === 'p' || name === 'h'

/**
 * Knows of the text that comes next in an OpenDocument text whether it is hidden. The styles come first, in the same tokens or in others.
 * `texts` is the XML from which all these tokens come. It is looked through before them, because a field can hide the paragraph before it.
 */
export class OpenHidden {
  private readonly styles = new Map<string, HidingStyle<string>>()
  private style: HidingStyle<string> = {}
  private readonly open: (boolean | 'whole')[] = [] // for each element that is open, whether what stands in it is hidden. In a whole one nothing is shown
  private readonly hidden: Set<number>
  private paragraphs = 0

  constructor(texts: string[] = []) {
    this.hidden = texts.some((xml) => xml.includes('hidden-paragraph')) ? hiddenParagraphs(texts) : new Set()
  }

  take(token: XmlToken): void {
    if (token.kind === 'close') this.open.pop()
    if (token.kind !== 'open') return
    const { name, attributes } = token
    if (name === 'style') this.add(attributes)
    else if (name === 'text-properties' && attributes['text:display']) this.style.hides = attributes['text:display'] === 'none'
    const isWhole = (isParagraph(name) && this.hidden.has(this.paragraphs++)) || this.open.at(-1) === 'whole'
    this.open.push(isWhole ? 'whole' : (this.says(name, attributes) ?? this.isHidden))
  }

  get isHidden(): boolean {
    return Boolean(this.open.at(-1))
  }

  private add(attributes: Record<string, string>): void {
    const family = attributes['style:family'], parent = attributes['style:parent-style-name']
    this.style = { base: parent && `${family}/${parent}` }
    this.styles.set(`${family}/${attributes['style:name']}`, this.style)
  }

  private says(name: string, attributes: Record<string, string>): boolean | undefined {
    const family = FAMILIES.get(name)
    if (family) return hidesText(this.styles, `${family}/${attributes['text:style-name']}`)
    // A whole section can be hidden, and a text whose condition does not hold.
    return attributes['text:display'] === 'none' || attributes['text:is-hidden'] === 'true' || undefined
  }
}

/**
 * The numbers of the paragraphs, counted in their order, that a field in them hides. The standard shows a paragraph when one of several
 * such fields says so: https://docs.oasis-open.org/office/OpenDocument/v1.3/os/part3-schema/OpenDocument-v1.3-os-part3-schema.html
 */
function hiddenParagraphs(texts: string[]): Set<number> {
  const hidden = new Set<number>()
  const open: { number: number; isHidden?: boolean }[] = [] // a paragraph can stand in a box of another one
  let paragraphs = 0
  for (const xml of texts) {
    for (const token of tokensOf(xml)) {
      const paragraph = open.at(-1)
      if (token.kind === 'text') continue
      if (token.kind === 'open' && isParagraph(token.name)) open.push({ number: paragraphs++ })
      else if (token.kind === 'open' && token.name === 'hidden-paragraph' && paragraph) {
        paragraph.isHidden = paragraph.isHidden !== false && token.attributes['text:is-hidden'] === 'true'
      } else if (token.kind === 'close' && isParagraph(token.name) && open.pop()?.isHidden) hidden.add(paragraph!.number)
    }
  }
  return hidden
}
