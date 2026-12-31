import { detailFor, scaled, type Size } from './picture-size'
import { FileProblem, type Picture } from './types'

/** So that one picture and its request stay below the 10 MB of a body: 5 MB are 6.7 MB as base64. */
const MOST_BYTES = 5_000_000
/** The first that is small enough is taken. Print is read as well at 0.75 as at 0.9, which was tried with GPT-6 Luna. */
const QUALITIES = [0.8, 0.7, 0.6, 0.5]

/**
 * What `draw` puts on a canvas of `size`, as a JPEG for the AI: smaller where the browser has no canvas so large, or the file would
 * be too large, so `draw` looks at the canvas for its size. It is written anew: nothing else that was in a photo comes along, such
 * as where it was taken.
 */
export async function jpegOf(size: Size, draw: (context: CanvasRenderingContext2D) => unknown): Promise<Picture> {
  for (let scale = 1; scale > 0.1; scale *= 0.85) {
    const smaller = scaled(size, scale)
    const canvas = Object.assign(document.createElement('canvas'), smaller)
    try {
      const context = canvas.getContext('2d')
      if (!context || !isWhite(context, smaller)) continue
      await draw(context)
      for (const quality of QUALITIES) {
        const file = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
        if (file && file.size <= MOST_BYTES) return { url: await dataUrl(file), detail: detailFor(smaller) }
      }
    } finally {
      canvas.width = canvas.height = 0 // Safari keeps the memory of a canvas for long otherwise
    }
  }
  throw new FileProblem('picture')
}

/** Paints it white, and looks whether it is: an iPhone stops at 16.7 million pixels, and says nothing. */
function isWhite(context: CanvasRenderingContext2D, { width, height }: Size): boolean {
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  return context.getImageData(width - 1, height - 1, 1, 1).data[3] === 255
}

function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
