/** The text of a document while it is read, as office-text.ts gives that of a new one: a paragraph is a line, and the cells of a table are apart by a tab. */
export class Lines {
  private text = ''
  private line = ''

  add(some: string): void {
    this.line += some
  }

  /** The end of a paragraph, or of a row of a table. `heading` is its level, or 0. */
  end(heading = 0): void {
    this.text += heading && this.line.trim() ? `${'#'.repeat(Math.min(6, heading))} ${this.line.trim()}\n` : `${this.line}\n`
    this.line = ''
  }

  /** The end of a paragraph in a cell, which stays on the line of its row. */
  endInCell(): void {
    this.line += ' '
  }

  endCell(): void {
    this.line = `${this.line.replace(/ $/, '')}\t`
  }

  /** Whether a paragraph has begun and not ended. */
  hasBegun(): boolean {
    return this.line.trim() !== ''
  }

  whole(): string {
    return (this.text + this.line).trim()
  }
}

/** The first page, the even and the odd ones have headers of their own, which mostly say the same. */
export const once = (text: string): string => [...new Set(text.split('\n').filter(Boolean))].join('\n')
