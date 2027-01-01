import { unzipSync } from 'fflate'
import { FileProblem } from './types'

/** Far more than the text of any document. A small zip can say that it holds much more than the memory of a computer. */
const MOST_BYTES = 500_000_000

/** The parts of a zip that `isWanted` asks for, unpacked, in the order of the zip. Throws `FileProblem`. */
export function unzipped(file: Uint8Array, isWanted: (path: string) => boolean): Record<string, Uint8Array<ArrayBuffer>> {
  let bytes = 0
  try {
    // First only the list at its end, which says how large each part will be. Nothing is unpacked of a file that is refused.
    unzipSync(file, {
      filter({ name, size, originalSize }) {
        if (isWanted(name)) bytes += Math.max(size, originalSize)
        return false
      },
    })
    if (bytes > MOST_BYTES) throw new FileProblem('damaged')
    return unzipSync(file, { filter: ({ name }) => isWanted(name) }) as Record<string, Uint8Array<ArrayBuffer>>
  } catch {
    throw new FileProblem('damaged')
  }
}
