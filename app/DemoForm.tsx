'use client'

import { useState, type FormEvent } from 'react'
import { AiNotice } from '@/components/AiNotice'
import { FilePicker, FileProgress } from '@/components/FilePicker'
import type { Chosen } from '@/lib/files/types'
import { t, type Locale } from '@/lib/i18n'
import { useAnswer } from '@/lib/use-answer'

export function DemoForm({ locale }: { locale: Locale }) {
  const [prompt, setPrompt] = useState('')
  const [files, setFiles] = useState<Chosen[]>([])
  const { answer, error, progress, problems, isRunning, ask, stop } = useAnswer('/api/chat')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (isRunning) stop() // while an answer is coming, the button is Stop
    else void ask({ prompt }, files)
  }

  return (
    <form onSubmit={submit} className="demo">
      <label htmlFor="prompt">{t(locale, 'promptLabel')}</label>
      <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={4000} rows={4} />
      <FilePicker files={files} onChange={setFiles} isDisabled={isRunning} problems={problems} locale={locale} />
      <button type="submit" className={isRunning ? 'button secondary' : 'button'}>{t(locale, isRunning ? 'stop' : 'send')}</button>
      <FileProgress progress={progress} locale={locale} />
      {error && <AiNotice code={error} locale={locale} />}
      <h2>{t(locale, 'answer')}</h2>
      <div aria-live="polite" aria-busy={isRunning} className="answer">{answer}</div>
      {answer && <p className="answer-check">{t(locale, 'aiCheck')}</p>}
    </form>
  )
}
