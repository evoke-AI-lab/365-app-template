'use client'

import { useEffect, useRef } from 'react'
import { t, type Locale } from '@/lib/i18n'

type Props = {
  lesson: string
  bodyClass: string
  markup: string
  title: string
  locale: Locale
  css: string
  script: string
}

// React owns the shell. Each studio owns one DOM island for its canvases, forms and focus.
// "markup" is authored in lesson/course.json. No request or user data enters it.
export function Classroom({ lesson, bodyClass, markup, title, locale, css, script }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const pending = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const surface = root.current
    const state = pending.current
    if (!surface || !state || surface.dataset.started) return
    surface.dataset.started = lesson
    const fail = () => {
      state.dataset.failed = 'true'
      state.hidden = false
      state.querySelector('p')!.textContent = t(locale, 'loadFailed')
    }
    const run = () => {
      if (surface.dataset.booting || !surface.isConnected) return
      surface.dataset.booting = 'true'
      document.body.classList.add(...bodyClass.split(/\s+/).filter(Boolean))
      surface.innerHTML = markup
      const bundle = document.createElement('script')
      bundle.src = script
      bundle.onerror = fail
      bundle.onload = () => {
        if (state.dataset.failed) return
        state.hidden = true
        surface.setAttribute('aria-busy','false')
        surface.dataset.ready = lesson
      }
      const crash = (error: ErrorEvent) => {
        if (error.filename === bundle.src && !surface.dataset.ready) fail()
      }
      window.addEventListener('error', crash)
      bundle.addEventListener('load', () => window.removeEventListener('error', crash))
      document.body.append(bundle)
    }
    const sheet = document.createElement('link')
    sheet.rel = 'stylesheet'
    sheet.href = css
    sheet.onload = run
    sheet.onerror = fail
    document.head.append(sheet)
  }, [lesson, bodyClass, markup, script, css, locale])

  return <>
    <link rel="preload" href={css} as="style" />
    <link rel="preload" href={script} as="script" />
    <div data-dd365-wait="" role="status" ref={pending}>
      <img alt="" width="72" height="72" src={(process.env.NEXT_PUBLIC_BASE_PATH ?? '') + '/work/resources/app-icon.svg'} />
      <strong>{title}</strong><p>{t(locale, 'loading')}</p>
      <button type="button" onClick={() => location.reload()}>{t(locale, 'retry')}</button>
    </div>
    <noscript>{t(locale, 'needsJs')}</noscript>
    <div ref={root} data-dd365-work="" aria-busy="true" lang={locale} />
  </>
}
