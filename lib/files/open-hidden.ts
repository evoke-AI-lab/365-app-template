import { hidesText, type HidingStyle } from './hiding-style'
import type { XmlToken } from './xml'

/** Which elements have a style that can hide their text, and of which family it is. */
const FAMILIES = new Map([['p', 'paragraph'], ['h', 'paragraph'], ['span', 'text']])

/** Knows of the text that comes next in an OpenDocument text whether it is hidden. The styles come first, in the same tokens or in others. */
export class OpenHidden {
  private readonly styles = new Map<string, HidingStyle<string>>()
  private style: HidingStyle<string> = {}
  private readonly open: boolean[] = [] // for each element that is open, whether what stands in it is hidden

  take(token: XmlToken): void {
    if (token.kind === 'close') this.open.pop()
    if (token.kind !== 'open') return
    const { name, attributes } = token
    if (name === 'style') this.add(attributes)
    else if (name === 'text-properties' && attributes['text:display']) this.style.hides = attributes['text:display'] === 'none'
    this.open.push(this.says(name, attributes) ?? this.isHidden)
  }

  get isHidden(): boolean {
    return this.open.at(-1) ?? false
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
