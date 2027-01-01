import { hidesText, type HidingStyle } from './hiding-style'
import { tokensOf, type XmlToken } from './xml'

type Styles = Map<string, HidingStyle<string>>
/** A paragraph or a run of characters that is open. `paragraph` and `style` are the names of the styles that hold for it. */
type Open = { isRun: boolean; isInHidden: boolean; paragraph?: string; style?: string; hides?: boolean; font?: string }

/** In Word a look is on when its element is there, unless that says otherwise. */
const isOn = (attributes: Record<string, string>) => !/^(0|false|off)$/.test(attributes['w:val'] ?? '')

/** What the styles of a Word document say of hidden text, by the names that its paragraphs and runs use. */
export function hidingStylesOf(xml: string): Styles {
  const styles: Styles = new Map()
  let style: HidingStyle<string> = {}
  for (const token of tokensOf(xml)) {
    if (token.kind !== 'open') continue
    const { name, attributes } = token
    if (name === 'style') styles.set(attributes['w:styleId'] ?? '', (style = {}))
    else if (name === 'basedOn') style.base = attributes['w:val']
    else if (name === 'vanish') style.hides = isOn(attributes)
  }
  return styles
}

/** Knows of the text that comes next in a Word document whether it is hidden, and its font where it says one. `styles` are those of the whole document. */
export class HiddenText {
  private readonly open: Open[] = []

  constructor(private readonly styles: Styles) {}

  take(token: XmlToken): void {
    if (token.kind === 'text') return
    const { name } = token
    const last = this.open.at(-1)
    if (name === 'p' || name === 'r') {
      // A box of text stands in a run, and is hidden with it.
      if (token.kind === 'open') this.open.push({ isRun: name === 'r', isInHidden: this.isHidden, paragraph: name === 'r' ? last?.paragraph : undefined })
      else this.open.pop()
    } else if (token.kind === 'open' && last) {
      if (name === 'pStyle') last.paragraph = token.attributes['w:val']
      // What a paragraph says itself of its characters is about the mark at its end.
      else if (name === 'rStyle' && last.isRun) last.style = token.attributes['w:val']
      else if (name === 'vanish' && last.isRun) last.hides = isOn(token.attributes)
      else if (name === 'rFonts' && last.isRun) last.font = token.attributes['w:ascii']
    }
  }

  get isHidden(): boolean {
    const last = this.open.at(-1)
    if (!last) return false
    return last.isInHidden || (last.isRun && (last.hides ?? this.isByStyle(last)))
  }

  get font(): string {
    return this.open.at(-1)?.font ?? ''
  }

  /** A style of characters that hides, in a paragraph whose style hides as well, shows its text again: so Word does it. */
  private isByStyle({ paragraph, style }: Open): boolean {
    return (hidesText(this.styles, paragraph) ?? false) !== (hidesText(this.styles, style) ?? false)
  }
}
