// next.config.ts runs this, before `next dev` and `next build`: it puts PDF.js where a browser can load it, in public/pdfjs/, when
// the app uses AI. Its program, the fonts that a PDF need not bring along, the tables for Chinese and the decoders for scans are
// 6 MB, and a page loads them with the first PDF only (lib/files/pdf.ts). An app without AI reads no files, so nothing of it is in
// its package.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const to = join(root, 'public/pdfjs')
const stamp = join(to, 'version.txt')

const { usesAi } = JSON.parse(readFileSync(join(root, '365.json'), 'utf8'))
if (!usesAi) rmSync(to, { recursive: true, force: true })
else {
  const manifest = createRequire(import.meta.url).resolve('pdfjs-dist/package.json')
  const { version } = JSON.parse(readFileSync(manifest, 'utf8'))
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== version) {
    rmSync(to, { recursive: true, force: true })
    // `legacy` also runs on a tablet that a school bought some years ago.
    for (const [from, name] of [
      ['legacy/build/pdf.min.mjs', 'pdf.min.mjs'], ['legacy/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'], ['LICENSE', 'LICENSE'],
      ['cmaps', 'cmaps'], ['standard_fonts', 'standard_fonts'], ['wasm', 'wasm'], ['iccs', 'iccs'],
    ]) cpSync(join(dirname(manifest), from), join(to, name), { recursive: true })
    writeFileSync(stamp, version)
  }
}
