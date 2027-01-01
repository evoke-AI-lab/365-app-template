import type { Allowance } from './allowance'
import { Lines } from './lines'
import { OpenHidden } from './open-hidden'
import type { Content } from './section'
import type { XmlToken } from './xml'

/** What stands inside a paragraph and is not its text: a shape, a note, a remark. Each has paragraphs of its own, or says nothing to a reader. */
export const NOT_TEXT = new Set([
  'frame', 'g', 'custom-shape', 'rect', 'line', 'polyline', 'polygon', 'regular-polygon', 'path', 'circle', 'ellipse', 'connector', 'caption', 'measure',
  'control', 'image', 'note', 'note-citation', 'annotation',
])
/** Whole parts that nobody sees: what was deleted, and how a Japanese word is said. */
const NOT_SHOWN = new Set(['tracked-changes', 'ruby-text'])
/** Where the number of a slide will be. */
const NUMBER_TO_COME = /^<number>$/
/** Pictures that no browser shows. Beside such a one a file often has the same as PNG. */
const NOT_FOR_BROWSERS = /\.(svg|svm|emf|wmf)$|^ObjectReplacements\//i

/** One text that is being made. A note has one of its own, because it stands in the middle of a paragraph. */
type Flow = { contents: Content[]; lines: Lines; cells: number }

/** Makes the text and the pictures of an OpenDocument text, of a slide, or of what lies on a sheet, from the tokens of its XML. */
export class OpenBody {
  private readonly main: Flow
  private readonly beside: { notes: Flow; comments: Flow }
  private readonly flows: Flow[]
  private readonly isText: boolean[] = [] // for each element that is open, whether what stands in it is text of a paragraph
  private readonly headings: number[] = [] // the levels of those that are open
  private readonly frames: { pictures: string[]; isRead: boolean }[] = []
  private leftOut = 0 // parts that nobody sees and that are open, one inside the other

  /**
   * `allowed` is what the whole file may say. `wordsOf` gives the words of a chart or a formula, which is a document of its own
   * inside the file. `hiding` knows what is hidden.
   */
  constructor(private readonly allowed: Allowance, private readonly wordsOf: (path: string) => string = () => '', private readonly hiding = new OpenHidden()) {
    const flow = (): Flow => ({ contents: [], lines: new Lines(allowed), cells: 0 })
    this.main = flow()
    this.beside = { notes: flow(), comments: flow() }
    this.flows = [this.main]
  }

  get contents(): Content[] {
    return this.contentsOf(this.main)
  }

  /** Footnotes, or the speaker's notes of a slide. */
  get notes(): Content[] {
    return this.contentsOf(this.beside.notes)
  }

  get comments(): Content[] {
    return this.contentsOf(this.beside.comments)
  }

  take(token: XmlToken): void {
    this.hiding.take(token) // all of them, because it counts the paragraphs
    if (token.kind !== 'text' && NOT_SHOWN.has(token.name)) {
      this.leftOut += token.kind === 'open' ? 1 : -1
      return
    }
    if (this.leftOut > 0) return
    if (token.kind === 'open') this.open(token.name, token.attributes)
    else if (token.kind === 'close') this.close(token.name)
    else if (this.isText.at(-1) && !this.hiding.isHidden && !NUMBER_TO_COME.test(token.text)) this.flow.lines.add(oneSpace(token.text))
  }

  private get flow(): Flow {
    return this.flows.at(-1)!
  }

  private contentsOf(flow: Flow): Content[] {
    const text = flow.lines.whole()
    if (text) flow.contents.push({ text })
    flow.lines = new Lines(this.allowed)
    return flow.contents
  }

  private open(name: string, attributes: Record<string, string>): void {
    const { flow } = this
    const isParagraph = name === 'p' || name === 'h'
    if (isParagraph && !flow.cells && flow.lines.hasBegun()) this.endLine() // a box inside a paragraph
    this.isText.push(isParagraph || (!NOT_TEXT.has(name) && this.isText.at(-1) === true))

    if (name === 'h') this.headings.push(Number(attributes['text:outline-level']) || 1)
    else if (name === 'note-body' || name === 'notes') this.flows.push(this.beside.notes)
    else if (name === 'annotation') this.flows.push(this.beside.comments)
    else if (name === 'table-cell' || name === 'covered-table-cell') flow.cells++
    else if (name === 'frame') this.frames.push({ pictures: [], isRead: false })
    else if (this.hiding.isHidden) return
    else if (name === 's') flow.lines.add(spaces(attributes))
    else if (name === 'tab') flow.lines.add('\t')
    else if (name === 'line-break') this.endLine()
    else if (name === 'image') this.frames.at(-1)?.pictures.push(pathOf(attributes))
    else if (name === 'object') this.object(pathOf(attributes))
  }

  private close(name: string): void {
    const { flow } = this
    this.isText.pop()
    if (name === 'p' || name === 'h') {
      this.endLine()
      if (name === 'h') this.headings.pop()
    } else if (name === 'table-cell' || name === 'covered-table-cell') {
      flow.lines.endCell()
      flow.cells = Math.max(0, flow.cells - 1)
    } else if (name === 'table-row') flow.lines.end()
    else if (name === 'frame') this.picture()
    else if ((name === 'note-body' || name === 'notes' || name === 'annotation') && this.flows.length > 1) this.flows.pop()
  }

  private endLine(): void {
    if (this.flow.cells) this.flow.lines.endInCell()
    else this.flow.lines.end(this.headings.at(-1))
  }

  /** A frame has one picture, and often the same once more in another format. That of a chart is not needed beside its numbers. */
  private picture(): void {
    const { pictures = [], isRead } = this.frames.pop() ?? {}
    const picture = pictures.find((path) => path && !NOT_FOR_BROWSERS.test(path)) ?? pictures.find(Boolean)
    if (picture && !isRead) this.contentsOf(this.flow).push({ picture })
  }

  private object(path: string): void {
    const words = path && this.wordsOf(path)
    if (!words) return
    this.frames.at(-1)!.isRead = true
    this.flow.lines.add(this.flow.cells ? oneSpace(words) : words)
  }
}

/** A line of the XML is not one of the document. */
export const oneSpace = (text: string) => text.replace(/[ \t\r\n]+/g, ' ')

/** `text:c` says how many, and a wrong file may say a milliard. */
export const spaces = (attributes: Record<string, string>) => ' '.repeat(Math.min(100, Number(attributes['text:c'] ?? 1) || 1))

/** Where a picture or an object is inside the file; empty for one on the web. */
function pathOf(attributes: Record<string, string>): string {
  const path = attributes['xlink:href'] ?? ''
  return /^[a-z]+:|^\//i.test(path) ? '' : path.replace(/^\.\//, '')
}
