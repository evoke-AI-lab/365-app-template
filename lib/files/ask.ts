import type { ContentPart } from '@/lib/ai'
import { inBatches } from './batches'
import type { Piece } from './types'

/** Two parts are read at a time. The portal allows a person four calls at once, and they may have another page open. */
const AT_ONCE = 2
/** After "too many at the moment", which costs nothing: how long to wait before the same part is sent again. */
const WAITS_MS = [5_000, 10_000, 20_000, 40_000, 60_000]

/** What a request is for: the notes on one part of the files, or the answer. lib/ai-route.ts reads it. */
export type Step = 'notes' | 'answer'

export type FilesQuestion = {
  pieces: AsyncIterable<Piece>
  /** Sends one request, shows its answer as it comes, and gives null or the code of what went wrong. */
  send: (step: Step, files: ContentPart[], show: (answer: unknown) => void) => Promise<string | null>
  show: (answer: unknown) => void
  /** The notes that there are already, by the number of their part. After a failure the same question goes on from them. */
  notes: Map<number, string>
  onNotes: (done: number) => void
  signal: AbortSignal
  wait?: (ms: number, signal: AbortSignal) => Promise<void>
}

/**
 * One question about any number of files. What fits into one request is asked at once. Otherwise the AI takes notes on each
 * part, and answers from the notes. Gives null, or the code of what went wrong, as `readAnswer` does.
 */
export async function askAboutFiles(question: FilesQuestion): Promise<string | null> {
  const { pieces, show, notes, signal } = question
  const batches = inBatches(pieces)
  const first = await batches.next()
  const second = await batches.next()
  if (second.done) return sent(question, 'answer', first.value ?? [], show)

  const error = await takeNotes(question, startingWith([first.value!, second.value], batches))
  if (error !== null || signal.aborted) return error
  const written = [...notes].sort(([a], [b]) => a - b).map(([n, text]) => ({ label: `Notes on part ${n + 1} of ${notes.size} of the files`, text }))
  // Notes on very many files can be too long as well. They are at most a tenth of what they are about, so this comes to an end.
  return askAboutFiles({ ...question, pieces: startingWith(written), notes: new Map() })
}

async function* startingWith<T>(some: T[], rest?: AsyncIterable<T>): AsyncGenerator<T> {
  yield* some
  if (rest) yield* rest
}

/** Notes on each batch that has none yet. Ends at the first failure, once what is on its way has come back. */
async function takeNotes(question: FilesQuestion, batches: AsyncIterable<ContentPart[]>): Promise<string | null> {
  const { notes, onNotes, signal } = question
  const running = new Set<Promise<void>>()
  let error: string | null = null

  async function take(n: number, batch: ContentPart[]) {
    let text = ''
    const code = await sent(question, 'notes', batch, (answer) => (text = String(answer)))
    if (signal.aborted) return
    if (code === null) onNotes(notes.set(n, text).size)
    else error ??= code
  }

  let n = 0
  for await (const batch of batches) {
    if (!notes.has(n)) {
      const one = take(n, batch).finally(() => running.delete(one))
      running.add(one)
      if (running.size >= AT_ONCE) await Promise.race(running)
    }
    if (error !== null || signal.aborted) break
    n++
  }
  await Promise.all(running)
  return error
}

/** Sends one request, and again after a while when there were too many at that moment. */
async function sent({ send, signal, wait = pause }: FilesQuestion, step: Step, files: ContentPart[], show: (answer: unknown) => void): Promise<string | null> {
  for (const ms of WAITS_MS) {
    const code = await send(step, files, show)
    if (code !== 'rate_limited' || signal.aborted) return code
    await wait(ms, signal)
    if (signal.aborted) return null
  }
  return send(step, files, show)
}

/** Waits, but not for somebody who has pressed Stop. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const end = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', end)
      resolve()
    }
    const timer = setTimeout(end, ms)
    signal.addEventListener('abort', end)
  })
}
