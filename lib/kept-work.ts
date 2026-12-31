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
export type Kept = { text: string; savedAt: number; mark: string }

/** Where it lies. `next` gets what is there and says what is to be there: null for nothing, undefined for no change. No other tab comes in between. */
export type Shelf = { change(next: (there: Kept | null) => Kept | null | undefined): Promise<void> }

/** So long after the last change it is written: not on every key, and soon enough for somebody who closes the lid. */
const PAUSE_MS = 1000

export function keepWork(shelf: Shelf, changed: (state: KeptState) => void) {
  let state: KeptState = 'off'
  /** Of what this page has read or written last. Another one on the shelf comes from another tab. */
  let mark: string | null = null
  let waiting: string | null = null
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
    if (waiting === null || (state !== 'saving' && state !== 'failed')) return
    const kept = { text: waiting, savedAt: Date.now(), mark: `${Date.now()}-${Math.random()}` }
    let isOurs = false
    try {
      await shelf.change((there) => {
        isOurs = (there?.mark ?? null) === mark
        return isOurs ? kept : undefined
      })
    } catch {
      return say('failed')
    }
    if (!isOurs) return say('elsewhere')
    mark = kept.mark
    if (waiting === kept.text) waiting = null
    say(waiting === null ? 'kept' : 'saving')
  }

  const writeNow = () => {
    clearTimeout(timer)
    return inTurn(write)
  }

  return {
    state: () => state,

    /**
     * Call once when the page opens. When there is kept work, `take` gets its text and puts it on the page. It checks the text as
     * strictly as a file that somebody chose, and throws when it is none of this app's; it gives false when the user has begun
     * already, and then the page stays as it is.
     */
    open: (take: (text: string, savedAt: number) => boolean) => inTurn(async () => {
      let found: Kept | null = null
      try {
        await shelf.change((there) => { found = there; return undefined })
      } catch {
        return // no storage in this browser: nothing is kept, and turning it on says so
      }
      const kept = found as Kept | null
      if (!kept) return
      mark = kept.mark
      let next: KeptState = 'unreadable'
      try {
        next = take(kept.text, kept.savedAt) ? 'kept' : 'elsewhere'
      } catch {
        // stays on the shelf: a later version of the app may read it
      }
      say(next)
    }),

    /** The user wants it: `text` is written at once, and every change after it. */
    turnOn(text: string) {
      if (state !== 'off') return last
      waiting = text
      say('saving')
      // Asks the browser not to clear it when the disk is full. Whatever it answers, the work is written.
      navigator.storage?.persist?.().catch(() => {})
      return writeNow()
    },

    /** Deletes what is kept, whichever tab wrote it, and keeps no more. The work on the page stays. */
    turnOff: () => {
      clearTimeout(timer)
      return inTurn(async () => {
        try {
          await shelf.change(() => null)
        } catch {
          if (mark !== null) return say('failed') // it is still there
        }
        mark = waiting = null
        say('off')
      })
    },

    /** Call after every change of the work, with all of it. Does nothing while it is off. */
    change(text: string) {
      if (state !== 'saving' && state !== 'kept' && state !== 'failed') return
      waiting = text
      say('saving')
      clearTimeout(timer)
      timer = setTimeout(writeNow, PAUSE_MS)
    },

    /** Writes what is still waiting. Call when the page is hidden: a phone may close it without another word. */
    writeNow,
  }
}

const STORE = 'work'

/** What another app or an older version may have put there is no kept work. */
function toKept(value: unknown): Kept | null {
  const { text, savedAt, mark } = (value ?? {}) as Record<string, unknown>
  return typeof text === 'string' && typeof savedAt === 'number' && typeof mark === 'string' ? { text, savedAt, mark } : null
}

/** This user's place in this browser. IndexedDB, because localStorage has 5 MB for all the apps of 365 together. */
export function browserShelf(slug: string, place: string): Shelf {
  const open = () => new Promise<IDBDatabase>((done, failed) => {
    const asked = indexedDB.open(`365-${slug}`, 1)
    asked.onupgradeneeded = () => asked.result.createObjectStore(STORE)
    asked.onsuccess = () => done(asked.result)
    asked.onerror = () => failed(asked.error)
  })
  return {
    async change(next) {
      const db = await open()
      try {
        await new Promise<void>((done, failed) => {
          const turn = db.transaction(STORE, 'readwrite')
          turn.oncomplete = () => done()
          turn.onabort = () => failed(turn.error)
          const store = turn.objectStore(STORE)
          const read = store.get(place)
          read.onsuccess = () => {
            const kept = next(toKept(read.result))
            if (kept) store.put(kept, place)
            else if (kept === null) store.delete(place)
          }
        })
      } finally {
        db.close()
      }
    },
  }
}
