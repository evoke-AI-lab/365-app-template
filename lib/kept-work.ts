import { storageKey } from '@/lib/storage'

// Work that stays in this browser until the next visit, for a user who asked for it: one database for each app, and in it one place
// for each user (lib/place.ts). It is a convenience and no safe:
// - every app under 365 has the same web address, so the scripts of all of them can read and delete what lies here;
// - the browser may clear it, Safari after 7 days in which nobody touched the site, and it is on one device only.
// So it is off until the user turns it on, nothing private goes in, and the app still offers its work as a file.

/**
 * - `off`: nothing is kept.
 * - `saving`: the last change is not written yet. `kept`: it is.
 * - `failed`: the browser did not take it: no room, or no storage in a private window. The next change tries again.
 * - `elsewhere`: another tab has changed or deleted what is kept. This page writes no more, so that neither loses its work unseen.
 * - `unreadable`: what is kept is not this app's work, or an older form of it. It stays as it is until the user deletes it.
 */
export type KeptState = 'off' | 'saving' | 'kept' | 'failed' | 'elsewhere' | 'unreadable'

/** One user's work, as the text of the file that the app would download. `mark` is new with every writing. */
export type Kept = { text: string; mark: string }

/** Where it lies. No other tab comes in between while one of these runs. */
export type Shelf = {
  read(): Promise<Kept | null>
  /** Puts `kept` in the place of the work with the mark `over`, or of nothing for null. False: something else is there, and it stays. */
  replace(over: string | null, kept: Kept): Promise<boolean>
  clear(): Promise<void>
}

/** So long after the last change it is written: not on every key, and soon enough for somebody who closes the lid. */
const PAUSE_MS = 1000

/** `text` gives the work as it is now. It is asked for only when something is written, so it may be long. */
export function keepWork(shelf: Shelf, text: () => string, changed: (state: KeptState) => void) {
  let state: KeptState = 'off'
  /** Of what this page has read or written last. Another one on the shelf comes from another tab. */
  let mark: string | null = null
  /** The work has changed since it was last written. */
  let waiting = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = Promise.resolve()

  function say(next: KeptState) {
    if (next === state) return
    state = next
    changed(next)
  }

  /** One after the other, in the order in which they were asked for. */
  const inTurn = (work: () => Promise<void>) => (last = last.then(work))

  async function write() {
    if (!waiting || (state !== 'saving' && state !== 'failed')) return
    waiting = false
    const next = `${Date.now()}-${Math.random()}`
    let isOurs: boolean
    try {
      isOurs = await shelf.replace(mark, { text: text(), mark: next })
    } catch {
      waiting = true
      return say('failed')
    }
    if (!isOurs) return say('elsewhere')
    mark = next
    if (!waiting) say('kept')
  }

  function writeNow() {
    clearTimeout(timer)
    return inTurn(write)
  }

  // A phone may close a page that is hidden without another word. (A server and most tests have no document.)
  globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) void writeNow() })

  return {
    state: () => state,

    /**
     * Call once when the page opens. When there is kept work, `take` gets its text and puts it on the page. It checks the text as
     * strictly as a file that somebody chose, and throws when it is none of this app's; it gives false when the user has begun
     * already, and then the page stays as it is.
     */
    open: (take: (text: string) => boolean) => inTurn(async () => {
      // No storage in this browser: nothing is kept, and turning it on says so.
      const kept = await shelf.read().catch(() => null)
      if (!kept) return
      mark = kept.mark
      let next: KeptState = 'unreadable'
      try {
        next = take(kept.text) ? 'kept' : 'elsewhere'
      } catch {
        // stays on the shelf: a later version of the app may read it
      }
      say(next)
    }),

    /** The user wants it: the work is written at once, and after every change. */
    turnOn() {
      if (state !== 'off') return last
      waiting = true
      say('saving')
      // Asks the browser not to clear it when the disk is full. Whatever it answers, the work is written.
      navigator.storage?.persist?.().catch(() => {})
      return writeNow()
    },

    /** Deletes what is kept, whichever tab wrote it, and keeps no more. The work on the page stays. */
    turnOff() {
      clearTimeout(timer)
      return inTurn(async () => {
        try {
          await shelf.clear()
        } catch {
          if (mark !== null) return say('failed') // it is still there
        }
        mark = null
        waiting = false
        say('off')
      })
    },

    /** Call after every change of the work. Does nothing while it is off. */
    change() {
      if (state !== 'saving' && state !== 'kept' && state !== 'failed') return
      waiting = true
      say('saving')
      clearTimeout(timer)
      timer = setTimeout(writeNow, PAUSE_MS)
    },
  }
}

const STORE = 'work'

/**
 * This user's place in this browser. IndexedDB, because localStorage has 5 MB for all the apps of 365 together. The mark lies beside
 * the text, not with it: whether another tab has written is asked before every writing, and the text may have many megabytes.
 */
export function browserShelf(place: string): Shelf {
  const MARK = [place, 'mark'], TEXT = [place, 'text']
  /** What another app may have put there is no mark and no work. */
  const textIn = ({ result }: IDBRequest<unknown>) => (typeof result === 'string' ? result : null)

  const open = () => new Promise<IDBDatabase>((done, failed) => {
    const asked = indexedDB.open(storageKey('work'), 1)
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE)
    asked.onsuccess = () => done(asked.result)
    asked.onerror = () => failed(asked.error)
  })

  /** Runs `work`, and gives its answer once the browser has stored everything. */
  async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> {
    const db = await open()
    try {
      return await new Promise<T>((done, failed) => {
        const turn = db.transaction(STORE, mode)
        const answer = work(turn.objectStore(STORE))
        turn.oncomplete = () => done(answer())
        turn.onabort = () => failed(turn.error)
      })
    } finally {
      db.close()
    }
  }

  return {
    read: () => inStore('readonly', (store) => {
      const mark = store.get(MARK), text = store.get(TEXT)
      return () => {
        const [itsMark, itsText] = [textIn(mark), textIn(text)]
        return itsMark !== null && itsText !== null ? { text: itsText, mark: itsMark } : null
      }
    }),
    replace: (over, kept) => inStore('readwrite', (store) => {
      const mark = store.get(MARK), isOurs = () => textIn(mark) === over
      mark.onsuccess = () => {
        if (!isOurs()) return
        store.put(kept.text, TEXT)
        store.put(kept.mark, MARK)
      }
      return isOurs
    }),
    clear: () => inStore('readwrite', (store) => {
      store.delete(MARK)
      store.delete(TEXT)
      return () => {}
    }),
  }
}
