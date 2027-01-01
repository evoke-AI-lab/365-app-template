import type { Allowance } from './allowance'
import type { IwaObject, Message } from './iwa'
import { IworkTables, type Table } from './iwork-table'
import type { Unread } from './section'

/** The types of objects that say something: texts, and what lies on a page and has one, if only under it. */
const TEXT = 2001, SHAPE = 2011, PLACE_FOR_TEXT = 7, PICTURE = 3005, FILM = 3007, GROUP = 3008, TABLE = 6000, IN_TEXT = 2003
const REMARK = 3056
/** Those that lie on a page by themselves. */
const LYING = [SHAPE, PICTURE, FILM, GROUP, TABLE]
/** The marks in a text for what is not a character, and for what ends a line without ending a paragraph. */
const OBJECT = /\ufffc/g, LINE_END = /[\r\v\f\x04\x05\u2028\u2029]/g
/** Groups in groups. Nobody makes so many, but a broken file may have them in a circle. */
const MOST_DEPTH = 50

/** Finds the words of the objects in a Pages, Keynote or Numbers file. Each object is read once, whatever names it again. */
export class IworkText {
  private readonly read = new Set<number>()
  private readonly tables: IworkTables
  private depth = 0

  /** `allowed` is what the whole file may say, what is left out goes into `unread`, and `written` says how a table is given. */
  constructor(
    private readonly objects: Map<number, IwaObject>,
    private readonly allowed: Allowance,
    unread: Set<Unread>,
    private readonly written: (table: Table, allowed: Allowance) => string,
  ) {
    this.tables = new IworkTables(objects, unread, (id) => this.of(id))
  }

  /** The texts of a kind that are left. */
  ofKind(kind: number): string {
    return this.rest(({ type, message }) => type === TEXT && message.number(1) === kind)
  }

  /** What is left of boxes, tables and pictures. */
  lying(): string {
    return this.rest(({ type }) => LYING.includes(type))
  }

  comments(): string {
    return this.rest(({ type }) => type === REMARK)
  }

  private rest(isWanted: (object: IwaObject) => boolean): string {
    return [...this.objects].filter(([, object]) => isWanted(object)).map(([id]) => this.of(id)).filter(Boolean).join('\n')
  }

  of(id: number | undefined): string {
    const object = this.objects.get(id ?? -1)
    if (id === undefined || !object || this.read.has(id) || this.depth > MOST_DEPTH) return ''
    this.read.add(id)
    this.depth++
    const text = [this.words(object), ...this.captions(object)].filter(Boolean).join('\n')
    this.depth--
    return text
  }

  private words({ type, message }: IwaObject): string {
    if (type === TEXT) return this.text(message)
    if (type === SHAPE) return this.shape(message)
    if (type === REMARK) return message.text(1).trim()
    if (type === PLACE_FOR_TEXT) return this.shape(message.message(1))
    if (type === GROUP) return message.references(2).map((id) => this.of(id)).filter(Boolean).join('\n')
    const table = type === TABLE ? this.tables.of(message) : undefined
    return table ? this.written(table, this.allowed) : ''
  }

  /** The title and the caption of a picture, a table or a box, when they are shown. */
  private captions({ type, message }: IwaObject): string[] {
    if (!LYING.includes(type)) return []
    const lying = type === SHAPE ? message.message(1)?.message(1) : message.message(1)
    return [[10, 12], [11, 13]].map(([field, isHidden]) => {
      const [caption] = lying?.number(isHidden) ? [] : (lying?.references(field) ?? [])
      return this.shape(this.objects.get(caption ?? -1)?.message.message(1))
    })
  }

  /** The text of a box: one that flows through several boxes, its own, or where a file of before 2019 has it. */
  private shape(shape: Message | undefined): string {
    const flow = this.objects.get(shape?.references(3)[0] ?? -1)
    return this.of(flow?.message.references(1)[0]) || this.of(shape?.references(4)[0]) || this.of(shape?.references(2)[0])
  }

  /** A text with the tables that stand in it, and without what somebody deleted while changes were followed. */
  private text(message: Message): string {
    const all = message.text(3)
    this.allowed.take(all.length)
    const objects = new Map(this.runs(message, 9))
    const shown = (from: number, to: number) =>
      all.slice(from, to).replace(OBJECT, (_, at: number) => this.inText(objects.get(from + at))).replace(LINE_END, '\n')
    let text = ''
    let from = 0
    let isDeleted = false
    for (const [at, change] of this.runs(message, 22)) {
      if (!isDeleted) text += shown(from, at)
      isDeleted = change !== undefined
      from = Math.max(from, at)
    }
    return (isDeleted ? text : text + shown(from, all.length)).trim()
  }

  /** From which character on an object holds: the one that stands there, or the one that says that it is deleted. */
  private runs(message: Message, field: number): [at: number, id: number | undefined][] {
    return (message.message(field)?.messages(1) ?? []).map((run) => [run.number(1) ?? 0, run.references(2)[0]])
  }

  private inText(id: number | undefined): string {
    const object = this.objects.get(id ?? -1)
    const words = object?.type === IN_TEXT ? this.of(object.message.references(1)[0]) : ''
    return words && `\n${words}\n`
  }
}
