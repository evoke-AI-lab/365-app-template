import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepWork, type Kept, type KeptState, type Shelf } from '@/lib/kept-work'

/** A user's place in one browser. Two pages with the same one are two tabs. `broken`: the browser takes nothing. */
function shelf() {
  const it = {
    there: null as Kept | null,
    writes: 0,
    broken: false,
    async change(next) {
      if (it.broken) throw new Error('QuotaExceededError')
      const kept = next(it.there)
      if (kept === undefined) return
      it.there = kept
      it.writes++
    },
  } satisfies Shelf & Record<string, unknown>
  return it
}

function page(on: Shelf) {
  const states: KeptState[] = []
  return { states, work: keepWork(on, (state) => states.push(state)) }
}

/** The page is opened, and shows what was kept. */
async function opened(on: Shelf) {
  const { states, work } = page(on)
  const shown: string[] = []
  await work.open((text) => { shown.push(text); return true })
  return { states, work, shown }
}

const pause = () => vi.advanceTimersByTimeAsync(1000)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('keepWork', () => {
  it('keeps nothing until the user turns it on', async () => {
    const browser = shelf(), { work } = await opened(browser)
    work.change('a goal')
    await pause()
    await work.writeNow()
    expect(browser.there).toBeNull()
    expect(work.state()).toBe('off')
  })

  it('writes at once when it is turned on, and the next visit begins with that work', async () => {
    const browser = shelf(), first = await opened(browser)
    await first.work.turnOn('a goal')
    expect(first.states).toEqual(['saving', 'kept'])
    const next = await opened(browser)
    expect(next.shown).toEqual(['a goal'])
    expect(next.work.state()).toBe('kept')
  })

  it('writes once the user pauses, and not for every change', async () => {
    const browser = shelf(), { work } = await opened(browser)
    await work.turnOn('')
    for (const text of ['r', 're', 'read']) { work.change(text); await vi.advanceTimersByTimeAsync(900) }
    expect([browser.writes, work.state()]).toEqual([1, 'saving'])
    await pause()
    expect([browser.writes, browser.there?.text, work.state()]).toEqual([2, 'read', 'kept'])
  })

  it('writes without the pause when the page is hidden', async () => {
    const browser = shelf(), { work } = await opened(browser)
    await work.turnOn('')
    work.change('read more')
    await work.writeNow()
    expect(browser.there?.text).toBe('read more')
    await pause()
    expect(browser.writes).toBe(2)
  })

  it('a change that comes while the last one is written is written too', async () => {
    const browser = shelf(), { work } = await opened(browser)
    await work.turnOn('')
    work.change('one')
    const writing = work.writeNow()
    work.change('two')
    await writing
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['two', 'kept'])
  })

  it('does not write over what another tab has kept in the meantime, and says so', async () => {
    const browser = shelf()
    await (await opened(browser)).work.turnOn('start')
    const one = await opened(browser), two = await opened(browser)
    one.work.change('from tab one')
    await pause()
    two.work.change('from tab two')
    await pause()
    expect(browser.there?.text).toBe('from tab one')
    expect(two.work.state()).toBe('elsewhere')
    expect(one.work.state()).toBe('kept')
  })

  it('work that was deleted in one tab does not come back from another', async () => {
    const browser = shelf()
    await (await opened(browser)).work.turnOn('private after all')
    const one = await opened(browser), two = await opened(browser)
    await one.work.turnOff()
    expect([browser.there, one.work.state()]).toEqual([null, 'off'])
    two.work.change('private after all!')
    await pause()
    expect([browser.there, two.work.state()]).toEqual([null, 'elsewhere'])
  })

  it('turning it on does not write over what another tab has begun to keep', async () => {
    const browser = shelf(), one = await opened(browser), two = await opened(browser)
    await one.work.turnOn('one')
    await two.work.turnOn('two')
    expect([browser.there?.text, two.work.state()]).toEqual(['one', 'elsewhere'])
  })

  it('a change that was waiting when it was turned off is not written any more', async () => {
    const browser = shelf(), { work } = await opened(browser)
    await work.turnOn('')
    work.change('last words')
    await work.turnOff()
    await pause()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
  })

  it('says when the browser does not take the work, and tries again with the next change', async () => {
    const browser = shelf(), { work } = await opened(browser)
    await work.turnOn('')
    browser.broken = true
    work.change('too much')
    await pause()
    expect(work.state()).toBe('failed')
    await work.turnOff()
    expect(work.state(), 'what was kept before is still there').toBe('failed')
    browser.broken = false
    work.change('less')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['less', 'kept'])
  })

  it('without storage in this browser the page opens as usual, and turning it on and off again harms nothing', async () => {
    const browser = shelf()
    browser.broken = true
    const { work, shown } = await opened(browser)
    expect([shown, work.state()]).toEqual([[], 'off'])
    await work.turnOn('a goal')
    expect(work.state()).toBe('failed')
    await work.turnOff()
    expect(work.state()).toBe('off')
  })

  it('leaves alone what the app cannot read, until the user deletes it', async () => {
    const browser = shelf()
    await (await opened(browser)).work.turnOn('from a later version')
    const { work } = page(browser)
    await work.open(() => { throw new Error('Not this version') })
    work.change('new work')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['from a later version', 'unreadable'])
    await work.turnOff()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
  })

  it('leaves the page to a user who began before the kept work was read', async () => {
    const browser = shelf()
    await (await opened(browser)).work.turnOn('yesterday')
    const { work } = page(browser)
    await work.open(() => false)
    work.change('today')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['yesterday', 'elsewhere'])
  })
})
