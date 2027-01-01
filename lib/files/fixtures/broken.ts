import { FileProblem } from '../types'

/**
 * What `read` says of a file that is broken in many ways, always the same ones: cut short, and with wrong bytes in it, which are
 * then wrong lengths, places and counts. `null` where it could be read all the same. Anything else than `FileProblem` is thrown on.
 */
export function readBroken(whole: Uint8Array, read: (file: Uint8Array) => unknown, times = 400): Set<string | null> {
  let last = 7
  const random = (below: number) => (last = (last * 1_103_515_245 + 12_345) & 0x7fffffff) % below
  const said = new Set<string | null>()
  for (let n = 0; n < times; n++) {
    const file = n % 4 === 0 ? whole.slice(0, random(whole.length)) : whole.slice()
    for (let wrong = n % 4 === 0 ? 0 : n % 40; wrong > 0; wrong--) file[random(file.length)] = [0, 0x7f, 0xff][random(3)]
    try {
      read(file)
      said.add(null)
    } catch (e) {
      if (!(e instanceof FileProblem)) throw e
      said.add(e.why)
    }
  }
  return said
}
