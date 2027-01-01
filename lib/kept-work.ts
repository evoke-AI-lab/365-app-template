import { storageKey } from '@/lib/storage'

// Work that stays until the next visit, for a user who asked for it. First in this browser: one database for each app, and in it one
// place for each user (lib/place.ts). And in the user's 365 account as well, where the portal keeps work for the app
// (lib/portal-shelf.ts), so that the same user finds it on another device. Both are a convenience and no safe:
// - every app under 365 has the same web address, so the scripts of all of them can read and delete what lies here or there;
// - the browser may clear its copy, Safari after 7 days in which nobody touched the site.
// So it is off until the user turns it on, nothing private goes in, and the app still offers its work as a file.

/**
 * - `off`: nothing is kept.
 * - `saving`: the last change is not written yet.
 * - `kept`: it is, in this browser. `both`: and the account has the same. `account`: the account has it, and this browser no copy.
 * - `two`: the account has other work than this page, from another device. This browser goes on keeping its own, and nothing is sent
 *   until the visitor has chosen: `choose`.
 * - `failed`: the browser did not take it: no room, or no storage in a private window. Or the account did not, and there is no copy
 *   here. The next change tries again.
 * - `elsewhere`: another tab has changed or deleted what is kept. This page writes no more, so that neither loses its work unseen.
 * - `unreadable`: what is kept is not this app's work, or an older form of it. It stays as it is until the user deletes it.
 */
export type KeptState = 'off' | 'saving' | 'kept' | 'both' | 'account' | 'two' | 'failed' | 'elsewhere' | 'unreadable'

/**
 * One user's work, as the text of the file that the app would download. `mark` is new with every writing. `sent` is the mark that the
 * account had last, as this browser knows: null for nothing yet, and not there when the user keeps this work on this device only.
 */
export type Kept = { text: string; mark: string; sent?: string | null }

/** Where it lies. No other tab comes in between while one of these runs. */
export type Shelf = {
  read(): Promise<Kept | null>
  /** Puts `kept` in the place of the work with the mark `over`, or of nothing for null. False: something else is there, and it stays. */
  replace(over: string | null, kept: Kept): Promise<boolean>
  clear(): Promise<void>
  /** Writes `sent` beside the work, if that still has this mark. */
  noteSent(mark: string, sent: string | null | undefined): Promise<void>
}

/** The second place, which the user's other devices reach too. Each of these fails when there is no answer, or a refusal. */
export type Account = {
  /** `off`: this app keeps nothing there. */
  look(): Promise<'off' | Kept | null>
  /** As on the shelf. Fails when it is refused for any other reason than that something else is there. */
  replace(over: string | null, kept: Kept): Promise<boolean>
  clear(): Promise<void>
}

export type Which = 'nothing' | 'here' | 'send' | 'same' | 'take' | 'gone' | 'account' | 'two'

/**
 * What became of the work since the last visit, by what lies in this browser and in the account.
 * - `here`: on this device only, as the user wanted. `account`: there only, from another device.
 * - `same`: both have it. `send`: the account does not have the last changes. `take`: another device went on, and here nothing changed.
 * - `gone`: it was sent, and deleted there since. `two`: it was changed in both places.
 */
export function whichWork(here: Kept | null, there: Kept | null): Which {
  if (!here) return there ? 'account' : 'nothing'
  if (!there) return here.sent === undefined ? 'here' : here.sent === null ? 'send' : 'gone'
  if (there.mark === here.mark) return 'same'
  if (there.mark === here.sent) return 'send'
  return here.mark === here.sent ? 'take' : 'two'
}

/** The one button for the nearest copy: a key of `keptWords` (lib/i18n.ts), and with `Ask` the question before it. */
export type KeptButton = 'keep' | 'keepBoth' | 'forget' | 'forgetHere' | 'forgetAccount'

/** So long after the last change it is written: not on every key, and soon enough for somebody who closes the lid. */
const PAUSE_MS = 1000
/** So long after a change the account gets it, with all that came since. A writing there costs money, and this browser has the work. */
const ACCOUNT_PAUSE_MS = 30_000
/** The page waits no longer than this for the account before it shows what is here. */
const ACCOUNT_WAIT_MS = 3000

/** The name of a writing. Fewer than 40 characters, each a digit, `.`, `-` or `e`, so the portal takes it as a version. */
const newMark = () => `${Date.now()}-${Math.random()}`

/** Runs what it is given one after the other, in the order in which it was asked for. */
function inTurn() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(work: () => Promise<T>): Promise<T> => {
    const done = last.then(work)
    last = done.catch(() => {})
    return done
  }
}

/**
 * `text` gives the work as it is now. It is asked for only when something is written, so it may be long. `changed` is called when the
 * state or the button is another. Without an `account` the work stays in this browser only.
 */
export function keepWork(shelf: Shelf, text: () => string, changed: (state: KeptState) => void, account: Account | null = null) {
  /** Why this page writes nothing. null while it does. */
  let stopped: 'off' | 'elsewhere' | 'unreadable' | null = 'off'
  /** Of what this page has read or written last in this browser. Another one there comes from another tab. */
  let mark: string | null = null
  /** How many changes there were, and how many of them are written: in this browser, or in the account when there is no copy here. */
  let changes = 0, written = 0
  /** The last writing there failed. */
  let hasFailed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  /** null once the account has said that it keeps nothing for this app. */
  let at365 = account
  /** The mark that the account had last, as this page knows. null: nothing yet. Not there: this work is not to be sent. */
  let sent: string | null | undefined
  /** The account answered when it was last asked. */
  let isReached = false
  /** The account has the work, and this browser no copy. */
  let isOnlyThere = false
  /** The account has other work, and the visitor has yet to choose. */
  let isTwo = false
  /** The marks of writings whose answer never came. The account may have one of them: that is this page's own work, and no quarrel. */
  const unanswered = new Set<string>()
  let sendTimer: ReturnType<typeof setTimeout> | undefined

  // Two lines, so that nothing here waits for an answer from there. What needs both stands in the account's line and asks for its turn in
  // the browser's, never the other way round. Only the opening of the page waits in the browser's line, for 3 seconds at most.
  const inBrowser = inTurn(), inAccount = inTurn()

  function state(): KeptState {
    if (stopped) return stopped
    if (hasFailed) return 'failed'
    if (isTwo) return 'two'
    if (changes !== written) return 'saving'
    if (isOnlyThere) return 'account'
    return isReached && sent === mark ? 'both' : 'kept'
  }

  function button(): KeptButton {
    if (stopped === 'off') return isReached ? 'keepBoth' : 'keep'
    if (isOnlyThere) return 'forgetAccount'
    // "The work in your account stays" is promised only when the account has this work and answers.
    return isReached && typeof sent === 'string' && !isTwo && !stopped ? 'forgetHere' : 'forget'
  }

  let told = `${state()} ${button()}`
  function tell() {
    const now = `${state()} ${button()}`
    if (now === told) return
    told = now
    changed(state())
  }

  function stop(why: 'off' | 'elsewhere' | 'unreadable') {
    stopped = why
    tell()
  }

  /** Nothing is kept any more. */
  function forget() {
    mark = null
    sent = undefined
    written = changes
    hasFailed = isOnlyThere = isTwo = false
    stop('off')
  }

  // ---------------------------------------------------------------- this browser

  async function write() {
    if (stopped || isOnlyThere || changes === written) return
    const upTo = changes, next = newMark()
    let isOurs: boolean
    try {
      isOurs = await shelf.replace(mark, { text: text(), mark: next, sent })
    } catch {
      hasFailed = true
      return tell()
    }
    if (!isOurs) return stop('elsewhere')
    mark = next
    written = upTo
    hasFailed = false
    sendLater()
    tell()
  }

  function writeNow() {
    clearTimeout(timer)
    return inBrowser(write)
  }

  /** The browser remembers what the account had last. When it does not, the next visit finds it out by the marks. */
  async function note() {
    if (mark !== null) await shelf.noteSent(mark, sent).catch(() => {})
  }

  /** The account's work, which the page shows since the change `upTo`, takes the place of this browser's. */
  async function putHere(there: Kept, upTo: number) {
    sent = there.mark
    written = upTo
    let isOurs: boolean
    try {
      isOurs = await shelf.replace(mark, { ...there, sent })
      hasFailed = false
    } catch {
      hasFailed = true
      changes++ // what the page shows is not written yet
      return
    }
    if (!isOurs) return stop('elsewhere')
    mark = there.mark
  }

  /** Deletes the copy in this browser, whichever tab wrote it. */
  async function removeHere() {
    if (isOnlyThere) return
    try {
      await shelf.clear()
    } catch {
      if (mark !== null) { // it is still there
        hasFailed = true
        stopped = null
        return tell()
      }
    }
    forget()
  }

  // ---------------------------------------------------------------- the account

  /** What is there. Fails as well when nothing is kept there for this app, and then it is not asked again. */
  async function look(): Promise<Kept | null> {
    const there = at365 ? await at365.look() : 'off'
    if (there !== 'off') return there
    at365 = null
    throw new Error('This app keeps nothing in the account')
  }

  /** What is there, or undefined when no answer comes in time. */
  const lookSoon = () => new Promise<Kept | null | undefined>((done) => {
    if (!at365) return done(undefined)
    const limit = setTimeout(() => done(undefined), ACCOUNT_WAIT_MS)
    void look().then(done, () => done(undefined)).finally(() => clearTimeout(limit))
  })

  function sendLater() {
    if (at365 && sent !== undefined) sendTimer ??= setTimeout(send, ACCOUNT_PAUSE_MS)
  }

  const send = () => inAccount(bring)

  /** What the account does not have yet, or null. What lies in this browser goes there as it is, with the same mark. */
  async function workToSend(): Promise<Kept | null> {
    if (isOnlyThere) return changes === written ? null : { text: text(), mark: newMark() }
    if (mark === sent) return null
    return inBrowser(async () => {
      if (stopped) return null
      const here = await shelf.read()
      if (here && here.mark === mark) return here
      stop('elsewhere')
      return null
    })
  }

  /** Writes `work` over what this page knows to be there. Gives `same` when it is there now, and otherwise what has happened to it. */
  async function replaceThere(at: Account, over: string | null, work: Kept): Promise<Which> {
    if (await at.replace(over, work)) return 'same'
    const there = await look()
    const known = there && unanswered.has(there.mark) ? there.mark : over
    const which = whichWork({ ...work, sent: known }, there)
    if (which !== 'send') return which
    if (await at.replace(known, work)) return 'same'
    throw new Error('The account changes at this moment')
  }

  /** Brings the account what it does not have yet. */
  async function bring() {
    clearTimeout(sendTimer)
    sendTimer = undefined
    if (!at365 || stopped || isTwo || sent === undefined) return
    const upTo = isOnlyThere ? changes : written // what this browser has not written yet does not go along
    let work: Kept | null = null, which: Which
    try {
      work = await workToSend()
      if (!work) return
      which = await replaceThere(at365, sent, work)
    } catch {
      if (work) unanswered.add(work.mark)
      isReached = false
      if (isOnlyThere) hasFailed = true
      return tell()
    }
    isReached = true
    if (isOnlyThere) hasFailed = false
    if (which === 'gone') return gone()
    if (which === 'two') isTwo = state() !== 'off'
    else {
      unanswered.clear()
      if (sent !== undefined) sent = work.mark
      if (!isOnlyThere) await inBrowser(note) // and so after a removal that is under way
      if (state() === 'off') {
        // The user has stopped meanwhile, and the work has arrived all the same. So the page says where it is, and can delete it there.
        stopped = null
        isOnlyThere = true
        sent = work.mark
      }
      if (isOnlyThere) written = upTo
      if (isOnlyThere && changes !== written) sendLater()
    }
    tell()
  }

  /** The work was deleted at 365. What is here stays, and is not sent again by itself: nobody has said yes to that. */
  async function gone() {
    if (isOnlyThere) return forget()
    sent = undefined
    await inBrowser(note)
    tell()
  }

  /**
   * Removes the copy in this browser when the account has the work. It is read back first, and has to have the mark and the text of what
   * goes. Otherwise nothing is removed, and the state says what is true.
   */
  async function leaveItThere() {
    await inBrowser(write)
    await bring()
    if (stopped || isTwo || mark !== sent) return
    try {
      const there = await look()
      if (!there) return await gone()
      await inBrowser(async () => {
        const here = await shelf.read()
        if (!here || here.mark !== mark) return stop('elsewhere')
        if (there.mark === here.mark && there.text === here.text) {
          await shelf.clear()
          mark = null
          isOnlyThere = true
        } else if (there.mark !== sent || here.mark === sent) isTwo = true
        // Otherwise the user has written on meanwhile. The account does not have that yet, so the copy stays.
      })
    } catch {
      isReached = false // or this browser did not answer: nothing was removed then either
    }
    if (isOnlyThere && changes !== written) sendLater()
    tell()
  }

  /** Deletes the work in the account, also when the app may keep no more there. */
  async function removeThere() {
    try {
      await account?.clear()
    } catch {
      isReached = false
      return tell() // it is still there, and the state goes on saying so
    }
    isReached = true
    forget()
  }

  // ---------------------------------------------------------------- the page

  let take: (text: string, chosen: boolean) => boolean = () => false

  /** Puts a text on the page. `begun`: the user has begun already, and the page stays as it is. */
  function show(kept: string, chosen = false): 'shown' | 'begun' | 'unreadable' {
    try {
      return take(kept, chosen) ? 'shown' : 'begun'
    } catch {
      return 'unreadable' // it stays where it is: a later version of the app may read it
    }
  }

  function openThere(there: Kept) {
    isOnlyThere = true
    sent = there.mark
    const seen = show(there.text)
    written = changes
    isTwo = seen === 'begun'
    stopped = seen === 'unreadable' ? seen : null
    tell()
  }

  async function openHere(here: Kept, there: Kept | null | undefined) {
    mark = here.mark
    sent = here.sent
    const which = there === undefined ? 'here' : whichWork(here, there)
    if (which === 'take' && there) {
      const seen = show(there.text)
      if (seen === 'begun') return stop('elsewhere')
      if (seen === 'shown') {
        stopped = null
        await putHere(there, changes)
        return tell()
      }
      // This version of the app cannot read it. So the page shows what is here, and the visitor sees that there is something else.
    }
    const seen = show(here.text)
    if (seen !== 'shown') return stop(seen === 'begun' ? 'elsewhere' : seen)
    stopped = null
    written = changes
    isTwo = which === 'two' || which === 'take'
    if (which === 'same') sent = mark
    if (which === 'gone') sent = undefined
    if (sent !== here.sent) await note()
    if (which === 'send') void send()
    tell()
  }

  // A phone may close a page that is hidden without another word. (A server and most tests have no document.)
  globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) void writeNow().then(send) })

  return {
    state,
    button,

    /**
     * Call once when the page opens. When there is kept work, `put` gets its text and puts it on the page. It checks the text as
     * strictly as a file that somebody chose, and throws when it is none of this app's; it gives false when the user has begun
     * already, and then the page stays as it is. Later it is called again when the user chooses the account's work in `two`: then
     * `chosen` is true, and the text takes the place of what is on the page.
     */
    open: (put: (text: string, chosen: boolean) => boolean) => inBrowser(async () => {
      take = put
      // No storage in this browser: nothing is kept here, and turning it on says so.
      const [here, there] = await Promise.all([shelf.read().catch(() => null), lookSoon()])
      isReached = there !== undefined
      if (here) return openHere(here, there)
      if (there) return openThere(there)
      tell() // the button may be another
    }),

    /**
     * The user wants it: the work is written at once, and after every change. `yesTo` is the button whose question the user said yes to.
     * Give it, because the account may answer in between, and a yes to "keep on this device" is none to sending the work.
     */
    turnOn(yesTo: 'keep' | 'keepBoth' = isReached ? 'keepBoth' : 'keep') {
      if (stopped !== 'off') return inBrowser(async () => {})
      stopped = null
      sent = yesTo === 'keepBoth' ? null : undefined
      changes++
      tell()
      // Asks the browser not to clear it when the disk is full. Whatever it answers, the work is written.
      navigator.storage?.persist?.().catch(() => {})
      return writeNow().then(() => void send())
    },

    /**
     * Deletes the nearest copy, and nothing else. The work on the page stays. `yesTo` is as for `turnOn`: a yes to "remove from this
     * device", which promises that the account's stays, is none to deleting the last copy.
     */
    turnOff(yesTo: KeptButton = button()) {
      clearTimeout(timer)
      // What is this browser's alone goes at once, also while something is on its way to the account.
      if (yesTo !== 'forgetHere' && yesTo !== 'forgetAccount') return inBrowser(removeHere)
      return inAccount(async () => {
        if (isOnlyThere !== (yesTo === 'forgetAccount')) return // pressed twice, and the first time has done it
        return isOnlyThere ? removeThere() : leaveItThere()
      })
    },

    /** Call after every change of the work. Writes nothing while it is off. */
    change() {
      changes++
      if (stopped) return
      if (isOnlyThere) sendLater() // and it stays `failed` until the account has taken it: nothing else has it
      else {
        hasFailed = false
        clearTimeout(timer)
        timer = setTimeout(writeNow, PAUSE_MS)
      }
      tell()
    },

    /** In `two`: goes on with the work of this page, or with the account's. The other one is replaced, and both places have the same. */
    choose: (which: 'here' | 'account') => inAccount(async () => {
      if (!isTwo) return
      let there: Kept | null
      try {
        there = await look()
      } catch {
        isReached = false
        return tell() // nothing has changed, and the choice can be made again
      }
      isReached = true
      if (stopped) return tell() // the user has stopped meanwhile, and wants nothing here
      if (which === 'account' && there) {
        if (show(there.text, true) !== 'shown') return tell()
        const upTo = changes
        isTwo = false
        sent = there.mark
        if (isOnlyThere) written = upTo
        else await inBrowser(() => putHere(there, upTo))
        return tell()
      }
      isTwo = false
      if (which === 'account') return gone()
      sent = there?.mark ?? null
      changes++ // under a new mark, whatever this browser has written already: the portal takes no writing that is called like the last
      await inBrowser(write)
      await bring()
    }),
  }
}

const STORE = 'work'

/**
 * This user's place in this browser. IndexedDB, because localStorage has 5 MB for all the apps of 365 together. The mark lies beside
 * the text, not with it: whether another tab has written is asked before every writing, and the text may have many megabytes. So does
 * `sent`, which an earlier version of this file did not write: then it is not there, and the work is this device's only.
 */
export function browserShelf(place: string): Shelf {
  const MARK = [place, 'mark'], TEXT = [place, 'text'], SENT = [place, 'sent']
  /** What another app may have put there is no mark and no work. */
  const textIn = ({ result }: IDBRequest<unknown>) => (typeof result === 'string' ? result : null)

  const putSent = (store: IDBObjectStore, sent: string | null | undefined) => (sent === undefined ? store.delete(SENT) : store.put(sent, SENT))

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
      const mark = store.get(MARK), text = store.get(TEXT), sent = store.get(SENT)
      return () => {
        const [itsMark, itsText] = [textIn(mark), textIn(text)]
        if (itsMark === null || itsText === null) return null
        return { text: itsText, mark: itsMark, sent: sent.result === null ? null : (textIn(sent) ?? undefined) }
      }
    }),
    replace: (over, kept) => inStore('readwrite', (store) => {
      const mark = store.get(MARK), isOurs = () => textIn(mark) === over
      mark.onsuccess = () => {
        if (!isOurs()) return
        store.put(kept.text, TEXT)
        store.put(kept.mark, MARK)
        putSent(store, kept.sent)
      }
      return isOurs
    }),
    clear: () => inStore('readwrite', (store) => {
      for (const key of [MARK, TEXT, SENT]) store.delete(key)
      return () => {}
    }),
    noteSent: (mark, sent) => inStore('readwrite', (store) => {
      const its = store.get(MARK)
      its.onsuccess = () => { if (textIn(its) === mark) putSent(store, sent) }
      return () => {}
    }),
  }
}
