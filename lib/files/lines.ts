import type { Allowance } from './allowance'

/** The text of a document while it is made: a paragraph is a line, and the cells of a table are apart by a tab. */
export class Lines {
  private text = ''
  /** The cells of this row that have ended, apart from what comes after them: a row may have a hundred thousand, and nobody goes through it again for each. */
  private cells = ''
  private line = ''
  private hasWords = false

  /** `allowed` is what the whole file may say. */
  constructor(private readonly allowed: Allowance) {}

  add(some: string): void {
    this.allowed.take(some.length)
    this.hasWords ||= some.trim() !== ''
    this.line += some
  }

  /** The end of a paragraph, or of a row of a table. `heading` is its level, or 0. */
  end(heading = 0): void {
    const line = this.cells + this.line
    this.allowed.take(1)
    this.text += heading && this.hasWords ? `${'#'.repeat(Math.min(6, heading))} ${line.trim()}\n` : `${line}\n`
    this.cells = this.line = ''
    this.hasWords = false
  }

  /** The end of a paragraph in a cell, which stays on the line of its row. */
  endInCell(): void {
    this.allowed.take(1)
    this.line += ' '
  }

  endCell(): void {
    this.allowed.take(1)
    this.cells += `${this.line.endsWith(' ') ? this.line.slice(0, -1) : this.line}\t`
    this.line = ''
  }

  /** Whether a paragraph has begun and not ended. */
  hasBegun(): boolean {
    return this.hasWords
  }

  whole(): string {
    return (this.text + this.cells + this.line).trim()
  }
}

/** The first page, the even and the odd ones have headers of their own, which mostly say the same. */
export const once = (text: string): string => [...new Set(text.split('\n').filter(Boolean))].join('\n')
