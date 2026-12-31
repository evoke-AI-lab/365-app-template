import type { ContentPart } from '@/lib/ai'
import { inBatches } from './batches'
import type { Piece, Step } from './types'

/** Two parts are read at a time. The portal allows a person four calls at once, and they may have another page open. */
const AT_ONCE = 2
/**
 * How long to wait before the same part is sent again, after what costs nothing and passes: too many calls at the moment, or the
 * portal could not find out in time what the visitor has left. The second happens while it is busy with large requests such as
 * these. It may also last, so the visitor is told sooner.
 */
const WAITS_MS: Partial<Record<string, number[]>> = {
  rate_limited: [5_000, 10_000, 20_000, 40_000, 60_000],
  usage_unavailable: [5_000, 10_000],
}
/**
 * How often notes may be taken on notes. Each time there are some twenty times fewer, so this is enough for a million photos. A
 * model that takes hardly more than it writes would never come to an end, and somebody pays for it.
 */
const MOST_ROUNDS = 5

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
export async function askAboutFiles(question: FilesQuestion, round = 1): Promise<string | null> {
  const { pieces, show, notes, onNotes, signal } = question
  const running = new Set<Promise<void>>()
  let error: string | null = null
  const isOver = () => error !== null || signal.aborted

  async function take(n: number, parts: ContentPart[]) {
    const found: string[] = []
    const code = await notesOn(question, parts, found)
    if (signal.aborted) return
    if (code === null) onNotes(notes.set(n, found.join('\n')).size)
    else error ??= code
  }

  let n = 0
  // The next part is read while two are on their way, and waits here until one of them is back.
  for await (const { parts, isLast } of inBatches(pieces, isOver)) {
    if (n === 0) {
      const code = isLast ? await sent(question, 'answer', parts, show) : 'request_too_large'
      if (code !== 'request_too_large' || round > MOST_ROUNDS) return code
    }
    if (running.size >= AT_ONCE) await Promise.race(running)
    if (isOver()) break
    if (!notes.has(n)) {
      const one = take(n, parts).finally(() => running.delete(one))
      running.add(one)
    }
    n++
  }
  await Promise.all(running)
  if (isOver()) return error

  const written = [...notes].sort(([a], [b]) => a - b).map(([n, text]) => ({ label: `Notes on part ${n + 1} of ${notes.size} of the files`, text }))
  return askAboutFiles({ ...question, pieces: each(written), notes: new Map() }, round + 1)
}

async function* each<T>(some: T[]): AsyncGenerator<T> {
  yield* some
}

/** Adds the notes on `parts` to `found`. When they are more than this model takes, which nobody knows before, it reads them in halves. */
async function notesOn(question: FilesQuestion, parts: ContentPart[], found: string[]): Promise<string | null> {
  let text = ''
  const code = await sent(question, 'notes', parts, (answer) => (text = String(answer)))
  if (code === null) found.push(text)
  const halves = code === 'request_too_large' ? inHalves(parts) : null
  if (!halves) return code
  return (await notesOn(question, halves[0], found)) ?? (question.signal.aborted ? null : notesOn(question, halves[1], found))
}

/** A picture stays with its name, which is the text before it. Null for what is one piece. */
function inHalves(parts: ContentPart[]): [ContentPart[], ContentPart[]] | null {
  const names = parts.flatMap((part, n) => (part.type === 'text' ? [n] : []))
  if (names.length < 2) return null
  const middle = names[Math.ceil(names.length / 2)]
  return [parts.slice(0, middle), parts.slice(middle)]
}

/** Sends one request, and again after a while when it was refused for a reason that passes (`WAITS_MS`). */
async function sent({ send, signal, wait = pause }: FilesQuestion, step: Step, files: ContentPart[], show: (answer: unknown) => void): Promise<string | null> {
  for (let again = 0; ; again++) {
    const code = await send(step, files, show)
    const ms = WAITS_MS[code ?? '']?.[again]
    if (ms === undefined || signal.aborted) return code
    await wait(ms, signal)
    if (signal.aborted) return null
  }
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
