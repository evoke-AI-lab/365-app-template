import { describe, expect, it, vi } from 'vitest'
import type { ContentPart } from '@/lib/ai'
import { askAboutFiles, type FilesQuestion } from './ask'
import type { Step } from './types'

/** Pictures of which six fit into one request. */
async function* photos(count: number) {
  for (let n = 1; n <= count; n++) yield { label: `File ${n}`, picture: { url: `data:${n}`, detail: 'original' as const } }
}
const names = (files: ContentPart[]) => files.flatMap((p) => (p.type === 'text' ? [p.text] : []))

function setup(count: number, reply: (step: Step, names: string[], call: number) => string | { code: string }, more: Partial<FilesQuestion> = {}) {
  const calls: { step: Step; files: string[] }[] = []
  const shown: unknown[] = []
  const waited: number[] = []
  const notes = new Map<number, string>()
  let running = 0
  const most = { atOnce: 0 }
  const question = (): FilesQuestion => ({
    pieces: photos(count),
    async send(step, files, show) {
      most.atOnce = Math.max(most.atOnce, ++running)
      calls.push({ step, files: names(files) })
      const answer = reply(step, names(files), calls.length)
      await new Promise((resolve) => setImmediate(resolve)) // long enough for the next part to be read
      running--
      if (typeof answer !== 'string') return answer.code
      show(answer)
      return null
    },
    show: (a) => shown.push(a),
    notes,
    onNotes: vi.fn(),
    signal: new AbortController().signal,
    wait: async (ms) => void waited.push(ms),
    ...more,
  })
  return { ask: () => askAboutFiles(question()), calls, shown, waited, notes, most }
}
const steps = (calls: { step: Step }[]) => calls.map(({ step }) => step)

describe('askAboutFiles', () => {
  it('asks at once about what fits into one request, or about nothing', async () => {
    const t = setup(6, () => 'Six photos.')
    expect(await t.ask()).toBeNull()
    expect(t.calls).toEqual([{ step: 'answer', files: ['File 1', 'File 2', 'File 3', 'File 4', 'File 5', 'File 6'] }])
    expect(t.shown).toEqual(['Six photos.'])
    const none = setup(0, () => 'Hello.')
    await none.ask()
    expect(none.calls).toEqual([{ step: 'answer', files: [] }])
  })

  it('takes notes on each part of what does not fit, two at a time, and answers from the notes in their order', async () => {
    const t = setup(30, (step, files) => (step === 'notes' ? `about ${files[0]}` : 'All of them.'))
    expect(await t.ask()).toBeNull()
    expect(steps(t.calls)).toEqual(['notes', 'notes', 'notes', 'notes', 'notes', 'answer'])
    expect(t.most.atOnce).toBe(2)
    expect(t.calls.at(-1)!.files).toEqual([1, 7, 13, 19, 25].map((n, i) => `Notes on part ${i + 1} of 5 of the files:\nabout File ${n}`))
    expect(t.shown).toEqual(['All of them.'])
  })

  it('waits when there were too many calls, longer each time, and sends the same part again', async () => {
    const t = setup(12, (step, _, call) => (step === 'notes' && call <= 3 ? { code: 'rate_limited' } : 'ok'))
    expect(await t.ask()).toBeNull()
    expect(t.waited.sort((a, b) => a - b)).toEqual([5000, 5000, 10_000])
    expect(steps(t.calls)).toEqual(['notes', 'notes', 'notes', 'notes', 'notes', 'answer'])
  })

  it('sends a part again when the portal could not find out what the visitor has left, but gives up soon: it may last', async () => {
    const once = setup(12, (step, _, call) => (step === 'notes' && call === 2 ? { code: 'usage_unavailable' } : 'ok'))
    expect(await once.ask()).toBeNull()
    expect(once.waited).toEqual([5000])
    expect(steps(once.calls)).toEqual(['notes', 'notes', 'notes', 'answer'])
    const always = setup(1, () => ({ code: 'usage_unavailable' }))
    expect(await always.ask()).toBe('usage_unavailable')
    expect(always.waited).toEqual([5000, 10_000])
    expect(always.calls).toHaveLength(3)
  })

  it('stops at another failure, and the next time pays only for the parts that are missing', async () => {
    let hasCredit = false
    const t = setup(24, (step, files) => (step === 'answer' || hasCredit || files[0] === 'File 1' ? 'ok' : { code: 'credit_exhausted' }))
    expect(await t.ask()).toBe('credit_exhausted')
    expect([...t.notes.keys()]).toEqual([0])
    expect(t.shown).toEqual([])
    hasCredit = true
    t.calls.length = 0
    expect(await t.ask()).toBeNull()
    expect(t.calls.map(({ files }) => files[0])).toEqual(['File 7', 'File 13', 'File 19', expect.stringContaining('Notes on part 1 of 4')])
  })

  it('a visitor who presses Stop has made no error, and nothing more is sent', async () => {
    const run = new AbortController()
    const t = setup(60, () => { run.abort(); return 'ok' }, { signal: run.signal })
    expect(await t.ask()).toBeNull()
    expect(t.calls.length).toBeLessThanOrEqual(2)
    expect(t.shown).toEqual([])
  })

  it('reads in halves what is more than the model takes, and answers from the notes on both', async () => {
    const most = 2 // so many pieces, and not the six that the portal's limits allow
    const t = setup(6, (step, files) => (files.length > most ? { code: 'request_too_large' } : step === 'notes' ? `about ${files.join(' and ')}` : 'All of them.'))
    expect(await t.ask()).toBeNull()
    expect(t.calls.map(({ step, files }) => [step, files.length])).toEqual([['answer', 6], ['notes', 6], ['notes', 3], ['notes', 2], ['notes', 1], ['notes', 3], ['notes', 2], ['notes', 1], ['answer', 1]])
    expect(t.calls.at(-1)!.files).toEqual(['Notes on part 1 of 1 of the files:\nabout File 1 and File 2\nabout File 3\nabout File 4 and File 5\nabout File 6'])
    expect(t.shown).toEqual(['All of them.'])
  })

  it('says so when the model does not even take one piece', async () => {
    const t = setup(1, () => ({ code: 'request_too_large' }))
    expect(await t.ask()).toBe('request_too_large')
    expect(steps(t.calls)).toEqual(['answer', 'notes'])
  })

  it('ends when the notes never get shorter: somebody pays for each', async () => {
    const t = setup(6, (step) => (step === 'notes' ? 'n'.repeat(1000) : { code: 'request_too_large' }))
    expect(await t.ask()).toBe('request_too_large')
    expect(steps(t.calls).filter((step) => step === 'notes')).toHaveLength(5)
  })

  it('takes notes on the notes when there are too many of them for one request', async () => {
    const t = setup(120, (step, files) => (step === 'answer' ? 'done' : files[0].startsWith('File') ? 'n'.repeat(20_000) : 'short'))
    expect(await t.ask()).toBeNull()
    expect(t.calls.filter(({ files }) => files[0].startsWith('Notes')).map(({ step }) => step)).toEqual(['notes', 'notes', 'answer'])
  })
})
