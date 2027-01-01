import { Bytes } from './bytes'
import { openCompound } from './compound'
import { oldSheetSections } from './old-sheet'
import { oldSlideSections } from './old-slides'
import { oldWordSections } from './old-word'
import type { Reading, Unread } from './section'
import { FileProblem } from './types'

/** The first byte of an Excel file that somebody wrote without the container. */
const TABLE_BEGINS = 0x09
/** What PowerPoint 95 called its slides. */
const SLIDES_95 = 'PP40'

/**
 * What a Word, PowerPoint or Excel file of 97 to 2003 says. The streams inside say which of them it is: its name can be wrong, and
 * the old programs had many names for the same thing. Throws `FileProblem`.
 */
export function readOldOffice(file: Uint8Array): Reading {
  const unread = new Set<Unread>()
  if (file[0] === TABLE_BEGINS) return { sections: oldSheetSections(new Bytes(file), unread), unread }
  const stream = openCompound(file)
  // A new Office file with a password is in this container too, and says nothing else.
  if (stream('EncryptedPackage')) throw new FileProblem('password')
  const word = stream('WordDocument')
  if (word) return { sections: oldWordSections(word, stream) }
  // A file for Excel 5 and 97 alike has both, and the second one has Unicode.
  const book = stream('Workbook') ?? stream('Book')
  if (book) return { sections: oldSheetSections(book, unread), unread }
  const slides = stream('PowerPoint Document')
  if (slides) return { sections: oldSlideSections(slides, stream('Current User')), unread: ['comments'] }
  throw new FileProblem(stream(SLIDES_95) ? 'oldOffice' : 'unsupported')
}
