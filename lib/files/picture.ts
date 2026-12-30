import { jpegOf } from './canvas'
import { detailFor, wholeSize } from './picture-size'
import { FileProblem, type Picture } from './types'

/**
 * A picture file for the AI, upright and with every pixel that it takes. Undefined when a side is shorter than `leastSide`: a
 * document has many that are a bullet or a line. Throws `FileProblem` when this browser cannot open it.
 */
export async function readPicture(file: Blob, leastSide = 1): Promise<Picture | undefined> {
  const address = URL.createObjectURL(file)
  try {
    const image = await opened(address)
    const whole = { width: image.naturalWidth, height: image.naturalHeight }
    if (Math.min(whole.width, whole.height) < leastSide) return undefined
    const { url, size } = await jpegOf(wholeSize(whole), (_, context, { width, height }) => context.drawImage(image, 0, 0, width, height))
    return { url, detail: detailFor(size) }
  } finally {
    URL.revokeObjectURL(address)
  }
}

/** An `<img>` turns a photo upright by itself, and runs no script that an SVG may have. */
function opened(address: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => (image.naturalWidth > 0 && image.naturalHeight > 0 ? resolve(image) : reject(new FileProblem('picture')))
    image.onerror = () => reject(new FileProblem('picture'))
    image.src = address
  })
}
