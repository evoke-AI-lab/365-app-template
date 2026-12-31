import type { Chosen } from './types'

/** What computers put into folders for themselves. `~$` is the mark of a document that is open in Office at the moment. */
const NOT_THE_VISITORS = /(^|\/)(\.|~\$|__MACOSX\/|Thumbs\.db$|desktop\.ini$)/i
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** What tells one chosen file from the others. */
export const keyOf = ({ file, path }: Chosen) => `${path}\n${file.size}\n${file.lastModified}`

/** The chosen files with `more`, in the order of their names (2 before 10), each once, and without what no visitor means. */
export function withMore(chosen: Chosen[], more: Chosen[]): Chosen[] {
  const known = new Map<string, Chosen>()
  for (const c of [...chosen, ...more]) if (!NOT_THE_VISITORS.test(c.path)) known.set(keyOf(c), c)
  return [...known.values()].sort((a, b) => byName.compare(a.path, b.path))
}

/** The files of an `<input type="file">`, of one that takes a folder too. */
export const chosenFrom = (files: Iterable<File>): Chosen[] => [...files].map((file) => ({ file, path: file.webkitRelativePath || file.name }))

/** The files that were dropped on the page, and all that is in the folders among them. Call it at once: later the list is empty. */
export async function dropped(data: DataTransfer): Promise<Chosen[]> {
  const entries = [...data.items].filter((item) => item.kind === 'file').map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }))
  const found = await Promise.all(entries.map(({ entry, file }) => (entry ? inEntry(entry) : file ? [{ file, path: file.name }] : [])))
  return found.flat()
}

async function inEntry(entry: FileSystemEntry): Promise<Chosen[]> {
  const path = entry.fullPath.replace(/^\//, '')
  if (entry.isFile) return [{ file: await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)), path }]
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  const found: Chosen[] = []
  // A browser gives a folder in portions of 100, and an empty one at its end.
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
    if (some.length === 0) return found
    for (const one of some) found.push(...(await inEntry(one)))
  }
}
