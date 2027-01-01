'use client'

import { memo, useState, useSyncExternalStore, type ChangeEvent, type DragEvent } from 'react'
import { chosenFrom, dropped, keyOf, withMore } from '@/lib/files/choose'
import type { Chosen, Why } from '@/lib/files/types'
import { t, type Key, type Locale } from '@/lib/i18n'
import type { Progress } from '@/lib/use-answer'

const WHY: Record<Why, Key> = {
  empty: 'whyEmpty',
  noText: 'whyNoText',
  unsupported: 'whyUnsupported',
  oldOffice: 'whyOldOffice',
  oldIwork: 'whyOldIwork',
  sound: 'whySound',
  google: 'whyGoogle',
  googleLink: 'whyGoogleLink',
  password: 'whyPassword',
  tooLong: 'whyTooLong',
  damaged: 'whyDamaged',
  picture: 'whyPicture',
  video: 'whyVideo',
}

/** Whether this browser can choose a folder: a phone may not. On the server nobody knows, so the button comes afterwards. */
const useFolders = () => useSyncExternalStore(() => () => {}, () => 'webkitdirectory' in HTMLInputElement.prototype, () => false)

type Props = {
  files: Chosen[]
  onChange: (files: Chosen[]) => void
  /** While the AI is asked: what was chosen stays as it is. */
  isDisabled: boolean
  problems: ReadonlyMap<File, Why>
  locale: Locale
}

/**
 * Where a visitor adds files or a folder to a question, for `ask(body, files)` of `useAnswer`. Nothing is uploaded or stored: the
 * browser reads the files when the visitor asks. The number of a file here is the one by which the AI knows it.
 * `memo`, because a folder may have thousands of files, and the page is drawn again with every key of the question.
 */
export const FilePicker = memo(function FilePicker({ files, onChange, isDisabled, problems, locale }: Props) {
  const [isOver, setIsOver] = useState(false)
  const hasFolders = useFolders()

  function choose(e: ChangeEvent<HTMLInputElement>) {
    onChange(withMore(files, chosenFrom(e.target.files ?? [])))
    e.target.value = '' // so that the same file can be chosen again after it was removed
  }

  async function drop(e: DragEvent) {
    e.preventDefault()
    setIsOver(false)
    if (!isDisabled) onChange(withMore(files, await dropped(e.dataTransfer)))
  }

  const chooser = (label: Key, folder?: { webkitdirectory: '' }) => (
    <label className="button secondary">
      {t(locale, label)}
      <input type="file" multiple disabled={isDisabled} onChange={choose} className="sr-only" {...folder} />
    </label>
  )

  return (
    <fieldset
      className={isOver ? 'file-picker is-over' : 'file-picker'}
      onDragOver={(e) => { e.preventDefault(); setIsOver(true) }}
      onDragLeave={() => setIsOver(false)}
      onDrop={(e) => void drop(e)}
    >
      <legend>{t(locale, 'filesLabel')}</legend>
      <p>{t(locale, 'filesKinds')}</p>
      <p><strong>{t(locale, 'filesPrivacy')}</strong></p>
      <div className="file-picker-choose">
        {chooser('chooseFiles')}
        {hasFolders && chooser('chooseFolder', { webkitdirectory: '' })}
        {hasFolders && <span>{t(locale, 'dropFiles')}</span>}
      </div>
      {files.length > 0 && (
        <>
          <p role="status">{t(locale, 'filesChosen', { count: String(files.length) })}</p>
          <ol tabIndex={0} aria-label={t(locale, 'filesLabel')}>
            {files.map((chosen) => {
              const why = problems.get(chosen.file)
              return (
                <li key={keyOf(chosen)}>
                  <span>{chosen.path}</span>
                  <button type="button" disabled={isDisabled} onClick={() => onChange(files.filter((f) => f !== chosen))} aria-label={t(locale, 'removeFile', { name: chosen.path })}>×</button>
                  {why && <strong>{t(locale, WHY[why])}</strong>}
                </li>
              )
            })}
          </ol>
          <button type="button" className="button secondary" disabled={isDisabled} onClick={() => onChange([])}>{t(locale, 'removeAllFiles')}</button>
        </>
      )}
    </fieldset>
  )
})

/** How far the files are read, for whoever waits. */
export function FileProgress({ progress, locale }: { progress: Progress | null; locale: Locale }) {
  return (
    <p role="status" className="file-progress">
      {progress && t(locale, 'readingFiles', { file: String(progress.file), files: String(progress.files) })}
      {progress && progress.notes > 0 && ` ${t(locale, 'notesOnFiles', { notes: String(progress.notes) })}`}
    </p>
  )
}
