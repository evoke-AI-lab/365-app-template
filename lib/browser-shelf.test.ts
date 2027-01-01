import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserShelf } from '@/lib/browser-shelf'
import { whichWork } from '@/lib/kept-work'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** As much of a browser's IndexedDB as the shelf uses. There is none in Node. */
function database() {
  const rows = new Map<string, unknown>()
  const answered = <T>(result: T) => {
    const asked = { result, onsuccess: () => {} }
    queueMicrotask(() => asked.onsuccess())
    return asked
  }
  const objectStore = () => ({
    get: (key: string[]) => answered(rows.get(key.join())),
    put: (value: unknown, key: string[]) => void rows.set(key.join(), value),
    delete: (key: string[]) => void rows.delete(key.join()),
  })
  const transaction = () => {
    const turn = { objectStore, oncomplete: () => {} }
    setTimeout(() => turn.oncomplete())
    return turn
  }
  return { rows, open: () => answered({ transaction, close: () => {} }) }
}

describe('browserShelf', () => {
  /** Waits for the browser, whose clock stands still here. */
  async function done<T>(work: Promise<T>): Promise<T> {
    await vi.advanceTimersByTimeAsync(10)
    return work
  }

  it('keeps beside the work what the account had last, and tells "nothing yet" from "not to be sent"', async () => {
    vi.stubGlobal('indexedDB', database())
    const browser = browserShelf('place')
    expect(await done(browser.read())).toBeNull()
    for (const [over, mark, sent] of [[null, 'a', null], ['a', 'b', 'a'], ['b', 'c', undefined]] as const) {
      expect(await done(browser.replace(over, { text: 'a goal', mark, sent }))).toBe(true)
      expect(await done(browser.read())).toEqual({ text: 'a goal', mark, sent })
    }
    await done(browser.noteSent('c', 'c'))
    expect((await done(browser.read()))?.sent).toBe('c')
    await done(browser.noteSent('another tab\'s', undefined))
    expect((await done(browser.read()))?.sent, 'of a mark that is not there').toBe('c')
    await done(browser.noteSent('c', undefined))
    expect(await done(browser.read())).toEqual({ text: 'a goal', mark: 'c' })
  })

  it('leaves nothing behind when it is cleared, and reads what an earlier version of the app kept as work of this device only', async () => {
    const its = database()
    vi.stubGlobal('indexedDB', its)
    const browser = browserShelf('place')
    await done(browser.replace(null, { text: 'a goal', mark: 'a', sent: 'a' }))
    await done(browser.clear())
    expect([...its.rows]).toEqual([])
    its.rows.set('place,mark', 'a').set('place,text', 'a goal')
    const before = await done(browser.read())
    expect(before).toEqual({ text: 'a goal', mark: 'a' })
    expect(whichWork(before, null)).toBe('here')
  })
})
