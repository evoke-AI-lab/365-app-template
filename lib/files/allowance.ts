import { FileProblem, type Why } from './types'

/**
 * So much of something as one file may have, whoever asks for it. What is in a file once can be named in it a million times, so it
 * is counted where it is used, before memory is taken for it.
 */
export class Allowance {
  constructor(private left: number, private readonly why: Why = 'damaged') {}

  take(amount: number): void {
    this.left -= amount
    if (!(this.left >= 0)) throw new FileProblem(this.why)
  }
}

/**
 * The text of one file, all its sheets, slides and parts together: a million rows with five cells of ten characters, or a hundred
 * novels. The AI would get more in some hundred requests, and a browser may have no room for a text that is twice as long.
 */
const MOST_CHARACTERS = 50_000_000
/** The cells of all sheets that have something: a million rows with five. What is repeated stands once in some files, and cells can lie on each other. */
const MOST_CELLS = 5_000_000
/** What a text is read from, unpacked: the XML of a sheet with a million rows and five cells in each. A small zip can say that it holds more than any computer has room for. */
export const MOST_UNPACKED_BYTES = 200_000_000

/** Counts the characters of a file while its text is made. A reader has one for the whole file. */
export const textAllowance = () => new Allowance(MOST_CHARACTERS, 'tooLong')
/** The same for the cells of a file that can say more of them than it has bytes. */
export const cellAllowance = () => new Allowance(MOST_CELLS, 'tooLong')
