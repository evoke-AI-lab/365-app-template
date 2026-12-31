import { strFromU8 } from 'fflate'
import { tokensOf } from './xml'
import { unzipped } from './zip'

/** What a Word, PowerPoint or Excel file has inside: a zip of XML parts and pictures, which name each other by ids. */
export interface OfficePackage {
  /** The XML of a part; empty when there is none, for the many parts that a file need not have. */
  xml(path: string): string
  /** A picture is unpacked when somebody asks for it: a presentation may have hundreds. */
  bytes(path: string): Uint8Array<ArrayBuffer> | undefined
  /** The parts that `path` names, by the ids that its XML uses. What is on the web is not one. */
  named(path: string): Map<string, string>
}

/** Throws `FileProblem` when it is no such file. */
export function openOffice(file: Uint8Array): OfficePackage {
  const parts = unzipped(file, (path) => /\.(xml|rels)$/i.test(path))
  const xml = (path: string) => (parts[path] ? strFromU8(parts[path]) : '')
  return {
    xml,
    bytes: (path) => unzipped(file, (name) => name === path)[path],
    named(path) {
      const [, folder, name] = /^(.*\/)?([^/]+)$/.exec(path)!
      const found = new Map<string, string>()
      for (const token of tokensOf(xml(`${folder ?? ''}_rels/${name}.rels`))) {
        if (token.kind !== 'open' || token.name !== 'Relationship' || token.attributes.TargetMode === 'External') continue
        found.set(token.attributes.Id, within(folder ?? '', token.attributes.Target ?? ''))
      }
      return found
    },
  }
}

/** The path of a part that is named from `folder`: `../media/a.png` from `ppt/slides/` is `ppt/media/a.png`. */
function within(folder: string, target: string): string {
  const steps: string[] = []
  for (const step of (target.startsWith('/') ? target : folder + target).split('/')) {
    if (step === '..') steps.pop()
    else if (step && step !== '.') steps.push(step)
  }
  return steps.join('/')
}
