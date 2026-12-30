import type { Picture } from './types'

/** OpenAI reads a picture in squares of 32 pixels ("patches"), and refuses one of more than this many. */
export const MOST_PATCHES = 30_000
/** Up to this many, `high` shows the model every pixel and says beforehand that the picture is cheap. */
export const HIGH_PATCHES = 2_500
/** `high` makes a picture smaller that is longer than this, however narrow it is. */
const HIGH_SIDE = 2_048

export type Size = { width: number; height: number }

const patches = ({ width, height }: Size) => Math.ceil(width / 32) * Math.ceil(height / 32)

/** `size` times `scale`, in whole pixels. */
export const scaled = ({ width, height }: Size, scale: number): Size => ({
  width: Math.max(1, Math.round(width * scale)),
  height: Math.max(1, Math.round(height * scale)),
})

function fitted(size: Size, mostPatches: number, mostSide: number): Size {
  let scale = Math.min(1, mostSide / Math.max(size.width, size.height), Math.sqrt((mostPatches * 32 * 32) / (size.width * size.height)))
  // A patch that is only begun counts as a whole one, so the last step is taken by trying.
  while (patches(scaled(size, scale)) > mostPatches) scale *= 0.995
  return scaled(size, scale)
}

/** The size at which a photo or a scan goes to the AI: every pixel, unless there are more than it takes. Small print needs them. */
export const wholeSize = (size: Size) => fitted(size, MOST_PATCHES, Infinity)

/** The size for what need not be read letter by letter: the page of a PDF whose text goes along with it. */
export const pageSize = (size: Size) => fitted(size, HIGH_PATCHES, HIGH_SIDE)

/** The `detail` with which the model sees every pixel of a picture of this size. */
export const detailFor = (size: Size): Picture['detail'] =>
  patches(size) <= HIGH_PATCHES && Math.max(size.width, size.height) <= HIGH_SIDE ? 'high' : 'original'
