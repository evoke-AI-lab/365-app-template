'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { askAboutFiles } from '@/lib/files/ask'
import { NothingToRead, readFiles } from '@/lib/files/read'
import type { Chosen, Why } from '@/lib/files/types'

/**
 * Post `body` to one of this app's own routes (lib/ai-route.ts), and `show` its answer: a text again and again as it grows, or
 * data once. Gives null, or the `code` of what went wrong (components/AiNotice.tsx has the words). A reader who stops it is no error.
 */
export async function readAnswer(path: `/api/${string}`, body: unknown, signal: AbortSignal, show: (answer: unknown) => void): Promise<string | null> {
  try {
    // The base path is /<slug> under the portal and empty standalone, so this one address works in both modes.
    const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (!res.ok || !res.body) {
      // The portal's gate says this without a body, when too much is on its way to the server at that moment.
      const isFull = res.status === 503 && res.headers.has('retry-after')
      return (await res.json().catch(() => null))?.error?.code ?? (isFull ? 'rate_limited' : 'error')
    }
    if (res.headers.get('content-type')?.startsWith('application/json')) {
      show(await res.json())
      return null
    }
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    for (let r = await reader.read(); !r.done; r = await reader.read()) show((text += r.value))
    return null
  } catch {
    return signal.aborted ? null : 'error'
  }
}

/** How far the reading of the files has come: which one of how many, and of how many parts there are notes. */
export type Progress = { file: number; files: number; notes: number }

/** What the last question was, and the notes on the parts of its files, so that the same one goes on where it stopped. */
type Kept = { question: string; files: Chosen[]; notes: Map<number, string> }

/**
 * The AI's answer from one of this app's own routes, for a client component. A route with `streamChat` gives a text that grows
 * while the reader watches; one with `chatJson` gives your type: `useAnswer<Quiz>('/api/quiz')`. `ask(body, files)` asks about
 * files too, of any size and number (components/FilePicker.tsx), when the route has a `question`.
 */
export function useAnswer<T = string>(path: `/api/${string}`) {
  const router = useRouter()
  const [answer, setAnswer] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState<AbortController | null>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [problems, setProblems] = useState<ReadonlyMap<File, Why>>(new Map())
  const kept = useRef<Kept | null>(null)

  async function ask(body: object, files: Chosen[] = []) {
    if (running) return
    const run = new AbortController()
    setRunning(run)
    setAnswer(null)
    setError(null)
    setProblems(new Map())
    const show = (a: unknown) => {
      setProgress(null)
      setAnswer(a as T)
    }
    setError(await (files.length === 0 ? readAnswer(path, body, run.signal, show) : askWith(files, body, run.signal, show)))
    setProgress(null)
    setRunning(null)
    router.refresh() // the AI credit in the top bar has changed
  }

  async function askWith(files: Chosen[], body: object, signal: AbortSignal, show: (answer: unknown) => void): Promise<string | null> {
    const question = JSON.stringify(body)
    if (kept.current?.question !== question || kept.current.files !== files) kept.current = { question, files, notes: new Map() }
    const { notes } = kept.current
    setProgress({ file: 1, files: files.length, notes: notes.size })
    const code = await askAboutFiles({
      pieces: readFiles(files, question, {
        onFile: (file) => setProgress((p) => p && { ...p, file }),
        onProblem: (n, why) => setProblems((known) => new Map(known).set(files[n - 1].file, why)),
      }),
      send: (step, parts, showIt) => readAnswer(path, { ...body, step, files: parts }, signal, showIt),
      show,
      notes,
      onNotes: (done) => setProgress((p) => p && { ...p, notes: done }),
      signal,
    }).catch((e: unknown) => (e instanceof NothingToRead ? 'files_unreadable' : 'error'))
    if (code === null && !signal.aborted) kept.current = null // answered: the same question again is a new one
    return code
  }

  return { answer, error, progress, problems, isRunning: running !== null, ask, stop: () => running?.abort() }
}
