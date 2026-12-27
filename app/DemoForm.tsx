'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { t, type Key, type Locale } from '@/lib/i18n'

const ERRORS: Record<string, Key> = {
  credit_exhausted: 'creditExhausted',
  ai_paused: 'aiPaused',
  rate_limited: 'rateLimited',
  usage_unavailable: 'usageUnavailable',
  account_inactive: 'accountInactive',
  // For whoever runs the portal to put right (no provider, or the app is registered as not using AI): trying again does not help.
  ai_not_configured: 'aiOff',
  app_without_ai: 'aiOff',
  unauthenticated: 'reload',
  invalid_request: 'invalidPrompt',
}

/** What went wrong, in words. Out of credit or paused, it also offers the way to run the app on one's own AI service. */
export function ErrorNotice({ code, locale, repoUrl }: { code: string; locale: Locale; repoUrl: string | null }) {
  return (
    <p role="alert" className="error">
      <strong>{t(locale, ERRORS[code] ?? 'error')}</strong>
      {code === 'ai_paused' && <span>{t(locale, 'aiPausedWhy')}</span>}
      {repoUrl && (code === 'credit_exhausted' || code === 'ai_paused') && (
        <a href={repoUrl} target="_blank" rel="noopener noreferrer">
          {t(locale, 'copyApp')}<span className="sr-only">{t(locale, 'newTab')}</span>
        </a>
      )}
    </p>
  )
}

export function DemoForm({ locale, repoUrl }: { locale: Locale; repoUrl: string | null }) {
  const router = useRouter()
  const [prompt, setPrompt] = useState('')
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState<AbortController | null>(null)

  async function ask(e: FormEvent) {
    e.preventDefault()
    if (running) return running.abort() // while an answer is coming, the button is Stop
    const run = new AbortController()
    setRunning(run)
    setAnswer('')
    setError(null)
    try {
      // The base path is /<slug> under the portal and empty standalone, so this one URL works in both modes.
      const res = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt }),
        signal: run.signal,
      })
      if (!res.ok || !res.body) return setError((await res.json().catch(() => null))?.error?.code ?? 'error')
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      for (let r = await reader.read(); !r.done; r = await reader.read()) setAnswer((a) => a + r.value)
    } catch {
      if (!run.signal.aborted) setError('error')
    } finally {
      setRunning(null)
      router.refresh() // the AI credit in the top bar has changed
    }
  }

  return (
    <form onSubmit={ask} className="demo">
      <label htmlFor="prompt">{t(locale, 'promptLabel')}</label>
      <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000} rows={4} />
      <button type="submit" className={running ? 'secondary' : undefined}>{t(locale, running ? 'stop' : 'send')}</button>
      {error && <ErrorNotice code={error} locale={locale} repoUrl={repoUrl} />}
      <h2>{t(locale, 'answer')}</h2>
      <div aria-live="polite" aria-busy={!!running} className="answer">{answer}</div>
    </form>
  )
}
