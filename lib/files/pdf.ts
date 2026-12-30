import type * as PdfJs from 'pdfjs-dist'
import { jpegOf } from './canvas'
import { detailFor, pageSize, scaled, wholeSize } from './picture-size'
import { FileProblem, type Piece } from './types'

/** Where scripts/pdfjs.mjs puts PDF.js, its fonts and its decoders, when the app uses AI. Only a visitor with a PDF loads them. */
const PDFJS = `${process.env.NEXT_PUBLIC_BASE_PATH}/pdfjs/`
/** A PDF is measured in points, 72 to the inch. Print of 5 points can be read at 300 dots to the inch, and not at 180. */
const POINTS = 72, SCAN_DPI = 300
/** A page with fewer characters than this is a scan, or a drawing: then only its picture says what is on it. */
const LEAST_TEXT = 200

let loading: Promise<typeof PdfJs> | null = null

function pdfJs(): Promise<typeof PdfJs> {
  loading ??= import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${PDFJS}pdf.min.mjs`).then(
    (pdfjs: typeof PdfJs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`
      return pdfjs
    },
    (e) => {
      loading = null // the next file tries again
      throw e
    },
  )
  return loading
}

/** Each page of a PDF as a picture and with its text, one after the other. Throws `FileProblem`. */
export async function* readPdf(file: Blob, label: string): AsyncGenerator<Piece> {
  const { getDocument } = await pdfJs()
  const task = getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: `${PDFJS}cmaps/`,
    standardFontDataUrl: `${PDFJS}standard_fonts/`,
    wasmUrl: `${PDFJS}wasm/`,
    iccUrl: `${PDFJS}iccs/`,
    verbosity: 0, // its warnings name what is in the visitor's file
  })
  try {
    const pdf = await task.promise.catch((e: unknown) => {
      throw new FileProblem((e as Error)?.name === 'PasswordException' ? 'password' : 'damaged')
    })
    for (let n = 1; n <= pdf.numPages; n++) {
      yield await readPage(await pdf.getPage(n), `${label}, page ${n} of ${pdf.numPages}`)
    }
  } finally {
    await task.destroy()
  }
}

async function readPage(page: PdfJs.PDFPageProxy, label: string): Promise<Piece> {
  const text = textOf((await page.getTextContent()).items)
  const paper = page.getViewport({ scale: 1 })
  const scan = scaled(paper, SCAN_DPI / POINTS)
  const { url, size } = await jpegOf(text.length < LEAST_TEXT ? wholeSize(scan) : pageSize(scan), async (canvas, _, { width }) => {
    await page.render({ canvas, viewport: page.getViewport({ scale: width / paper.width }) }).promise
  })
  page.cleanup()
  return { label, ...(text && { text }), picture: { url, detail: detailFor(size) } }
}

/** The text of a page in the order in which the PDF has it. */
export const textOf = (items: object[]): string =>
  items.map((item) => ('str' in item ? `${item.str}${'hasEOL' in item && item.hasEOL ? '\n' : ''}` : '')).join('').trim()
