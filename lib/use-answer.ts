'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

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
    if (!res.ok || !res.body) return (await res.json().catch(() => null))?.error?.code ?? 'error'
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

/**
 * The AI's answer from one of this app's own routes, for a client component. A route with `streamChat` gives a text that grows
 * while the reader watches; one with `chatJson` gives your type: `useAnswer<Quiz>('/api/quiz')`.
 */
export function useAnswer<T = string>(path: `/api/${string}`) {
  const router = useRouter()
  const [answer, setAnswer] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState<AbortController | null>(null)

  async function ask(body: unknown) {
    if (running) return
    const run = new AbortController()
    setRunning(run)
    setAnswer(null)
    setError(null)
    setError(await readAnswer(path, body, run.signal, (a) => setAnswer(a as T)))
    setRunning(null)
    router.refresh() // the AI credit in the top bar has changed
  }

  return { answer, error, isRunning: running !== null, ask, stop: () => running?.abort() }
}
