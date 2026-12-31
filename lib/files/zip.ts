import { unzipSync } from 'fflate'
import { FileProblem } from './types'

/** Far more than the text of any document. A small zip can say that it holds much more than the memory of a computer. */
const MOST_BYTES = 500_000_000

/** The parts of a zip that `isWanted` asks for, unpacked, in the order of the zip. Throws `FileProblem`. */
export function unzipped(file: Uint8Array, isWanted: (path: string) => boolean): Record<string, Uint8Array<ArrayBuffer>> {
  let left = MOST_BYTES
  try {
    return unzipSync(file, {
      filter({ name, size, originalSize }) {
        if (!isWanted(name)) return false
        left -= Math.max(size, originalSize)
        if (left < 0) throw new FileProblem('damaged')
        return true
      },
    }) as Record<string, Uint8Array<ArrayBuffer>>
  } catch {
    throw new FileProblem('damaged')
  }
}
