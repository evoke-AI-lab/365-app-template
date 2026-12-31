import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { keepWork, type Kept, type KeptState, type Shelf } from '@/lib/kept-work'

/** A user's place in one browser. Two pages with the same one are two tabs. `broken`: the browser takes nothing. `busy`: not before this. */
function shelf() {
  const it = { there: null as Kept | null, writes: 0, broken: false, busy: Promise.resolve() }
  async function use() {
    await it.busy
    if (it.broken) throw new Error('QuotaExceededError')
  }
  const its: Shelf = {
    async read() { await use(); return it.there },
    async replace(over, kept) {
      await use()
      if ((it.there?.mark ?? null) !== over) return false
      it.there = kept
      it.writes++
      return true
    },
    async clear() { await use(); it.there = null },
  }
  return Object.assign(it, its)
}

/** A page, and the user who writes on it. */
function page(on: Shelf) {
  let text = ''
  const states: KeptState[] = []
  const work = keepWork(on, () => text, (state) => states.push(state))
  return { work, states, text: () => text, write(now: string) { text = now; work.change() }, show(kept: string) { text = kept; return true } }
}

/** The page is opened, and shows what was kept. */
async function opened(on: Shelf) {
  const tab = page(on)
  await tab.work.open(tab.show)
  return tab
}

/** A page of a user who already keeps this work. */
async function keeping(on: Shelf, text: string) {
  const tab = await opened(on)
  tab.write(text)
  await tab.work.turnOn()
  return tab
}

const pause = () => vi.advanceTimersByTimeAsync(1000)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('keepWork', () => {
  it('keeps nothing until the user turns it on', async () => {
    const browser = shelf(), { work, write } = await opened(browser)
    write('a goal')
    await pause()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
  })

  it('writes at once when it is turned on, and the next visit begins with that work', async () => {
    const browser = shelf(), first = await keeping(browser, 'a goal')
    expect(first.states).toEqual(['saving', 'kept'])
    const next = await opened(browser)
    expect([next.text(), next.work.state()]).toEqual(['a goal', 'kept'])
  })

  it('writes once the user pauses, and not for every change', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, '')
    for (const text of ['r', 're', 'read']) { write(text); await vi.advanceTimersByTimeAsync(900) }
    expect([browser.writes, work.state()]).toEqual([1, 'saving'])
    await pause()
    expect([browser.writes, browser.there?.text, work.state()]).toEqual([2, 'read', 'kept'])
  })

  it('writes without the pause when the page is hidden, which a phone may then close', async () => {
    const screen = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('document', screen)
    const browser = shelf(), { write } = await keeping(browser, '')
    write('read more')
    screen.hidden = true
    screen.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(browser.there?.text).toBe('read more')
    await pause()
    expect(browser.writes).toBe(2)
  })

  it('a change that comes while the last one is being written is written too', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, '')
    let free = () => {}
    browser.busy = new Promise((done) => { free = done })
    write('one')
    await pause()
    write('two')
    free()
    await vi.advanceTimersByTimeAsync(0)
    expect([browser.there?.text, work.state()]).toEqual(['one', 'saving'])
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['two', 'kept'])
  })

  it('does not write over what another tab has kept in the meantime, and says so', async () => {
    const browser = shelf()
    await keeping(browser, 'start')
    const one = await opened(browser), two = await opened(browser)
    one.write('from tab one')
    await pause()
    two.write('from tab two')
    await pause()
    expect(browser.there?.text).toBe('from tab one')
    expect([one.work.state(), two.work.state()]).toEqual(['kept', 'elsewhere'])
  })

  it('work that was deleted in one tab does not come back from another', async () => {
    const browser = shelf()
    await keeping(browser, 'private after all')
    const one = await opened(browser), two = await opened(browser)
    await one.work.turnOff()
    expect([browser.there, one.work.state()]).toEqual([null, 'off'])
    two.write('private after all!')
    await pause()
    expect([browser.there, two.work.state()]).toEqual([null, 'elsewhere'])
  })

  it('turning it on does not write over what another tab has begun to keep', async () => {
    const browser = shelf(), one = await opened(browser), two = await opened(browser)
    one.write('one')
    two.write('two')
    await one.work.turnOn()
    await two.work.turnOn()
    expect([browser.there?.text, two.work.state()]).toEqual(['one', 'elsewhere'])
  })

  it('a change that was waiting when it was turned off is not written any more', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, '')
    write('last words')
    await work.turnOff()
    await pause()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
  })

  it('says when the browser does not take the work, and tries again with the next change', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, '')
    browser.broken = true
    write('too much')
    await pause()
    expect(work.state()).toBe('failed')
    await work.turnOff()
    expect(work.state(), 'what was kept before is still there').toBe('failed')
    browser.broken = false
    write('less')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['less', 'kept'])
  })

  it('without storage in this browser the page opens as usual, and turning it on and off again harms nothing', async () => {
    const browser = shelf()
    browser.broken = true
    const { work, text } = await opened(browser)
    expect([text(), work.state()]).toEqual(['', 'off'])
    await work.turnOn()
    expect(work.state()).toBe('failed')
    await work.turnOff()
    expect(work.state()).toBe('off')
  })

  it('leaves alone what the app cannot read, until the user deletes it', async () => {
    const browser = shelf()
    await keeping(browser, 'from a later version')
    const { work, write } = page(browser)
    await work.open(() => { throw new Error('Not this version') })
    write('new work')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['from a later version', 'unreadable'])
    await work.turnOff()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
  })

  it('leaves the page to a user who began before the kept work was read', async () => {
    const browser = shelf()
    await keeping(browser, 'yesterday')
    const { work, write } = page(browser)
    await work.open(() => false)
    write('today')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['yesterday', 'elsewhere'])
  })
})
