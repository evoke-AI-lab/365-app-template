import { jpegOf } from './canvas'
import { scaled } from './picture-size'
import { FileProblem, type Piece } from './types'

/** A picture a second, and never more than this for one video: a long one has them further apart. */
const MOST_PICTURES = 300
/** The longer side of a picture. A slide or a blackboard can be read at this, and a second costs about a thousand tokens. */
const SIDE = 1280
/** A video that the browser cannot go on with says nothing at all. */
const PATIENCE_MS = 20_000

/** When the pictures are taken, in seconds: each in the middle of the time that it stands for. */
export function pictureTimes(duration: number): number[] {
  const count = Math.min(MOST_PICTURES, Math.max(1, Math.round(duration)))
  return Array.from({ length: count }, (_, n) => ((n + 0.5) * duration) / count)
}

/** `65.4` seconds as `1:05`. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** What can be seen in a video, a picture at a time. Its sound is not read. Throws `FileProblem` when this browser cannot play it. */
export async function* readVideo(file: Blob, label: string): AsyncGenerator<Piece> {
  const address = URL.createObjectURL(file)
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' })
  try {
    await until(video, 'loadeddata', () => {
      video.src = address
      // An iPhone loads nothing of a video that nobody plays, and Safari has no picture of one that never played.
      video.play().catch(() => {})
    })
    video.pause()
    if (video.videoWidth === 0) throw new FileProblem('video')
    // What a browser recorded itself does not say how long it is, until somebody asks for its end.
    if (video.duration === Infinity) await until(video, 'seeked', () => (video.currentTime = Number.MAX_SAFE_INTEGER))
    const { duration, videoWidth: width, videoHeight: height } = video
    if (!Number.isFinite(duration)) throw new FileProblem('video')

    const size = scaled({ width, height }, Math.min(1, SIDE / Math.max(width, height)))
    for (const time of pictureTimes(duration)) {
      await until(video, 'seeked', () => (video.currentTime = time))
      const picture = await jpegOf(size, (context) => context.drawImage(video, 0, 0, context.canvas.width, context.canvas.height))
      yield { label: `${label}, at ${clock(time)} of ${clock(duration)}`, picture }
    }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(address)
  }
}

/** Does `start`, and waits for `event`. */
function until(video: HTMLVideoElement, event: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const over = new AbortController()
    const fail = () => {
      over.abort()
      reject(new FileProblem('video'))
    }
    const timer = setTimeout(fail, PATIENCE_MS)
    over.signal.addEventListener('abort', () => clearTimeout(timer))
    video.addEventListener(event, () => { over.abort(); resolve() }, { signal: over.signal })
    video.addEventListener('error', fail, { signal: over.signal })
    start()
  })
}
