'use client'

import { useState, type FormEvent } from 'react'
import { AiNotice } from '@/components/AiNotice'
import { t, type Locale } from '@/lib/i18n'
import { useAnswer } from '@/lib/use-answer'

export function DemoForm({ locale }: { locale: Locale }) {
  const [prompt, setPrompt] = useState('')
  const { answer, error, isRunning, ask, stop } = useAnswer('/api/chat')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (isRunning) stop() // while an answer is coming, the button is Stop
    else void ask({ prompt })
  }

  return (
    <form onSubmit={submit} className="demo">
      <label htmlFor="prompt">{t(locale, 'promptLabel')}</label>
      <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000} rows={4} />
      <button type="submit" className={isRunning ? 'button secondary' : 'button'}>{t(locale, isRunning ? 'stop' : 'send')}</button>
      {error && <AiNotice code={error} locale={locale} />}
      <h2>{t(locale, 'answer')}</h2>
      <div aria-live="polite" aria-busy={isRunning} className="answer">{answer}</div>
      {answer && <p className="answer-check">{t(locale, 'aiCheck')}</p>}
    </form>
  )
}
