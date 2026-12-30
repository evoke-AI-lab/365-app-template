import { scaled, type Size } from './picture-size'
import { FileProblem } from './types'

/** So that one picture and its request stay below the 10 MB of a body: 5 MB are 6.7 MB as base64. */
const MOST_BYTES = 5_000_000
/** The first that is small enough is taken. Print is read as well at 0.75 as at 0.9, which was tried with GPT-6 Luna. */
const QUALITIES = [0.8, 0.7, 0.6, 0.5]

/** A white canvas, or null when the browser cannot hold one of this size. An iPhone stops at 16.7 million pixels, and says nothing. */
export function canvasOf({ width, height }: Size): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  return context.getImageData(width - 1, height - 1, 1, 1).data[3] === 255 ? { canvas, context } : null
}

/**
 * What `draw` puts on a canvas of `size`, as a JPEG in a `data:` address: smaller where the browser has no canvas so large, or
 * the file would be too large. It is written anew, so nothing else that was in a photo comes along, such as where it was taken.
 */
export async function jpegOf(size: Size, draw: (canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, size: Size) => unknown): Promise<{ url: string; size: Size }> {
  for (let scale = 1; scale > 0.1; scale *= 0.75) {
    const smaller = scaled(size, scale)
    const made = canvasOf(smaller)
    if (!made) continue
    await draw(made.canvas, made.context, smaller)
    for (const quality of QUALITIES) {
      const file = await new Promise<Blob | null>((resolve) => made.canvas.toBlob(resolve, 'image/jpeg', quality))
      if (file && file.size <= MOST_BYTES) {
        made.canvas.width = made.canvas.height = 0 // Safari keeps the memory of a canvas for long otherwise
        return { url: await dataUrl(file), size: smaller }
      }
    }
  }
  throw new FileProblem('picture')
}

function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}
