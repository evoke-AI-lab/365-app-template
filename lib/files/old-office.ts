import { openCompound } from './compound'
import { oldWordSections } from './old-word'
import type { Reading } from './section'
import { FileProblem } from './types'

/**
 * What a Word, PowerPoint or Excel file of 97 to 2003 says. The streams inside say which of them it is: its name can be wrong, and
 * the old programs had many names for the same thing. Throws `FileProblem`.
 */
export function readOldOffice(file: Uint8Array): Reading {
  const stream = openCompound(file)
  // A new Office file with a password is in this container too, and says nothing else.
  if (stream('EncryptedPackage')) throw new FileProblem('password')
  const word = stream('WordDocument')
  if (word) return { sections: oldWordSections(word, stream) }
  throw new FileProblem('unsupported')
}
