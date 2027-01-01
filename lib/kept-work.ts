import { storageKey } from '@/lib/storage'

// Work that stays until the next visit, for a user who asked for it. First in this browser: one database for each app, and in it one
// place for each user (lib/place.ts). And in the user's 365 account as well, where the portal keeps work for the app
// (lib/portal-shelf.ts), so that the same user finds it on another device. Both are a convenience and no safe:
// - every app under 365 has the same web address, so the scripts of all of them can read and delete what lies here or there;
// - the browser may clear its copy, Safari after 7 days in which nobody touched the site.
// So it is off until the user turns it on, nothing private goes in, and the app still offers its work as a file.

/**
 * - `off`: nothing is kept, here or there, as far as this page knows.
 * - `left`: the user has stopped, and as far as this page knows the account still has a copy. Nothing is sent before a new yes.
 * - `saving`: the last change is not written yet.
 * - `kept`: it is, in this browser. `both`: and the account has the same. `account`: the account has it, and this browser no copy.
 * - `two`: the account has other work than this page, from another device. This browser goes on keeping its own, and nothing is sent
 *   until the visitor has chosen: `choose`.
 * - `failed`: the browser did not take it: no room, or no storage in a private window. Or the account did not, and there is no copy
 *   here. The next change tries again.
 * - `elsewhere`: another tab has changed or deleted what is kept. This page writes no more, so that neither loses its work unseen.
 * - `unreadable`: what is kept is not this app's work, or an older form of it. It stays as it is until the user deletes it.
 */
export type KeptState = 'off' | 'left' | 'saving' | 'kept' | 'both' | 'account' | 'two' | 'failed' | 'elsewhere' | 'unreadable'

/** The last change will be there at the next visit, so nobody has to save a file before they leave. */
export const isSafe = (state: KeptState) => state === 'kept' || state === 'both' || state === 'account'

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
/** With nothing in this browser, `open` is over after this, whether the account has answered or not. An answer that comes later counts. */
const ACCOUNT_WAIT_MS = 3000

/** The name of a writing. Fewer than 40 characters, each a digit, `.`, `-` or `e`, so the portal takes it as a version. */
const newMark = () => `${Date.now()}-${Math.random()}`

/** Runs what it is given one after the other, in the order in which it was asked for. */
function inTurn() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(work: () => Promise<T>): Promise<T> => {
    const done = last.then(work)
    last = done.then(() => {}, () => {}) // without its answer, which may be the whole work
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
  /** The user has said stop on this page, and has not said yes since. */
  let hasSaidStop = false
  /** Of what this page has read or written last in this browser. Another one there comes from another tab. */
  let mark: string | null = null
  /** How many changes there were, and how many of them are written: in this browser, or in the account when there is no copy here. */
  let changes = 0, written = 0
  /**
   * With this change the account's work took the place of what the page had shown. What this browser wrote before it is older work,
   * which is never sent: it would take the place of the newer.
   */
  let since = 0
  /** The last writing there failed. */
  let hasFailed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  /** null once the account has said that it keeps nothing for this app. */
  let at365 = account
  /** The version in the account from which the work of this page goes on. null: none yet. Not there: this work is not to be sent. */
  let sent: string | null | undefined
  /** The account answered when it was last asked. */
  let isReached = false
  /** The account has something, as far as this page knows: this work, an older form of it, or other work. */
  let isThere = false
  /** The account has the work, and this browser no copy. */
  let isOnlyThere = false
  /** The account has other work, and the visitor has yet to choose. Or has chosen, and the account has not answered to that yet. */
  let isTwo = false, isChoosing = false
  /**
   * More versions from which the work of this page goes on, besides `sent`: of writings whose answer never came, and of what the account
   * had when the user stopped. When it has one of them, that is no quarrel.
   */
  const earlier = new Set<string>()
  let sendTimer: ReturnType<typeof setTimeout> | undefined

  // Two lines, so that nothing here waits for an answer from there. What needs both stands in the account's line and asks for its turn in
  // the browser's, never the other way round.
  const inBrowser = inTurn(), inAccount = inTurn()

  function state(): KeptState {
    if (stopped === 'off') return hasSaidStop && isThere ? 'left' : 'off'
    if (stopped) return stopped
    if (hasFailed) return 'failed'
    if (isTwo) return 'two'
    if (changes !== written) return 'saving'
    if (isOnlyThere) return 'account'
    return isReached && sent === mark ? 'both' : 'kept'
  }

  function button(): KeptButton {
    if (isOnlyThere || state() === 'left') return 'forgetAccount'
    if (stopped === 'off') return isReached ? 'keepBoth' : 'keep'
    // "The work in your account stays" is promised only when the account has this work and answers.
    return isReached && typeof sent === 'string' && !isTwo && !stopped && written >= since ? 'forgetHere' : 'forget'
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

  /** Until a new yes. That goes on from what the account has now, unless the page has never shown it. */
  function sendNoMore() {
    if (typeof sent === 'string' && !isTwo && stopped !== 'unreadable') earlier.add(sent)
    sent = undefined
    hasSaidStop = true
  }

  /** This page keeps nothing any more. What the account has stays there, and the state goes on saying so. */
  function forget() {
    sendNoMore()
    mark = null
    written = changes
    hasFailed = isOnlyThere = isTwo = false
    stop('off')
  }

  // ---------------------------------------------------------------- this browser

  /** `over`: what the account had last, for the next visit to know. True once this browser has the last change. */
  async function write(over = sent): Promise<boolean> {
    if (stopped || isOnlyThere || changes === written) return false
    const upTo = changes, next = newMark()
    let isOurs: boolean
    try {
      isOurs = await shelf.replace(mark, { text: text(), mark: next, sent: over })
    } catch {
      hasFailed = true
      tell()
      return false
    }
    if (!isOurs) {
      stop('elsewhere')
      return false
    }
    mark = next
    written = upTo
    hasFailed = false
    sendLater()
    tell()
    return true
  }

  function writeNow() {
    clearTimeout(timer)
    return inBrowser(() => write())
  }

  /** The browser remembers what the account had last. When it does not, the next visit finds it out by the marks. */
  async function note() {
    if (mark !== null && written >= since) await shelf.noteSent(mark, sent).catch(() => {})
  }

  /**
   * The page shows the account's work now, and goes on from it. This browser gets it in the place of its own, unless it has no copy.
   * Without room for it the older work stays here, and the state is `failed` until a writing succeeds.
   */
  async function goOnWith(there: Kept) {
    stopped = null
    isTwo = false
    sent = there.mark
    earlier.clear()
    if (isOnlyThere) {
      written = changes
      return
    }
    since = ++changes
    await inBrowser(async () => {
      if (stopped || written >= since) return // a later change is written already
      let isOurs: boolean
      try {
        isOurs = await shelf.replace(mark, { ...there, sent: there.mark })
      } catch {
        hasFailed = true
        return
      }
      if (!isOurs) return stop('elsewhere')
      mark = there.mark
      written = since
      hasFailed = false
    })
  }

  /** Deletes the copy in this browser, whichever tab wrote it. */
  async function removeHere() {
    if (stopped === 'off') return // pressed twice, and the first time has done it
    try {
      await shelf.clear()
    } catch {
      if (mark !== null) { // it is still there
        sendNoMore()
        hasFailed = true
        stopped = null
        return tell()
      }
    }
    forget()
  }

  // ---------------------------------------------------------------- the account

  /** The account has answered: it has something of this user, or nothing. */
  function heard(hasWork: boolean) {
    isReached = true
    isThere = hasWork
  }

  /** What is there. Fails as well when nothing is kept there for this app, and then it is not asked again. */
  async function look(): Promise<Kept | null> {
    const there = at365 ? await at365.look() : 'off'
    if (there === 'off') {
      at365 = null
      throw new Error('This app keeps nothing in the account')
    }
    heard(there !== null)
    return there
  }

  function sendLater() {
    if (at365 && sent !== undefined) sendTimer ??= setTimeout(send, ACCOUNT_PAUSE_MS)
  }

  const send = () => inAccount(bring)

  /** What the account does not have yet, or null. What lies in this browser goes there as it is, with the same mark. */
  async function workToSend(): Promise<Kept | null> {
    if (isOnlyThere) return changes === written ? null : { text: text(), mark: newMark() }
    if (mark === null || mark === sent || written < since) return null
    return inBrowser(async () => {
      if (stopped) return null
      const here = await shelf.read()
      if (here && here.mark === mark) return here
      stop('elsewhere')
      return null
    })
  }

  /** The version from which the work of this page goes on: `over`, or what is `there` when that is one of this page's own. */
  const goesOnFrom = (over: string | null, there: Kept | null) => (there && earlier.has(there.mark) ? there.mark : over)

  /**
   * Writes `work` over what this page knows to be there. Gives `same` when it is there now, and otherwise what has happened to it: `send`
   * when it could still be sent, but the user has stopped meanwhile.
   */
  async function replaceThere(at: Account, over: string | null, work: Kept): Promise<Which> {
    if (await at.replace(over, work)) return 'same'
    const there = await look(), known = goesOnFrom(over, there)
    const which = whichWork({ ...work, sent: known }, there)
    if (which !== 'send' || sent !== over) return which
    if (await at.replace(known, work)) return 'same'
    throw new Error('The account changes at this moment')
  }

  /** Brings the account what it does not have yet. The user may stop, and begin again, before it answers. */
  async function bring() {
    clearTimeout(sendTimer)
    sendTimer = undefined
    if (!at365 || stopped || isTwo || sent === undefined) return
    const upTo = changes, over = sent
    let work: Kept | null = null, which: Which
    try {
      work = await workToSend()
      if (!work) return
      which = await replaceThere(at365, over, work)
    } catch {
      if (work) earlier.add(work.mark)
      isReached = false
      if (isOnlyThere) hasFailed = true
      return tell()
    }
    heard(which !== 'gone')
    if (isOnlyThere) hasFailed = false
    if (which === 'gone' && sent === over) return gone()
    if (which === 'gone' || which === 'send') return tell()
    if (which === 'two') isTwo = state() !== 'left'
    else {
      earlier.clear()
      earlier.add(work.mark)
      // After a stop it is not there, and stays so: what comes now was sent before.
      if (sent !== undefined) sent = work.mark
      if (!isOnlyThere) await inBrowser(note)
      else {
        written = upTo
        if (changes !== written) sendLater()
      }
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
    await inBrowser(() => write())
    await bring()
    if (stopped || isTwo || mark === null || mark !== sent) return
    try {
      const there = await look()
      if (!there) return await gone()
      await inBrowser(async () => {
        if (stopped) return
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
    heard(false)
    if (isOnlyThere) forget()
    tell()
  }

  // ---------------------------------------------------------------- the page

  let take: (text: string, instead: boolean) => boolean = () => false

  /** Puts a text on the page. `begun`: the user has begun already, and the page stays as it is. */
  function show(kept: string, instead = false): 'shown' | 'begun' | 'unreadable' {
    try {
      return take(kept, instead) ? 'shown' : 'begun'
    } catch {
      return 'unreadable' // it stays where it is: a later version of the app may read it
    }
  }

  function openHere(here: Kept) {
    mark = here.mark
    sent = here.sent
    if (!isReached) isThere = account !== null && typeof sent === 'string' // a guess, until the account answers
    const seen = show(here.text)
    if (seen === 'begun') sent = undefined // what the user has begun goes on from nothing
    if (seen !== 'shown') return stop(seen === 'begun' ? 'elsewhere' : seen)
    earlier.add(here.mark) // the last visit may have sent it, and never heard of it
    stopped = null
    written = changes
    tell()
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

  /** The account has answered to the opening of the page. That may take a while, and the user has not waited for it. */
  async function meet(there: Kept | null) {
    if (hasSaidStop || stopped === 'elsewhere') return tell()
    if (stopped === 'off') return there ? openThere(there) : tell()
    if (sent !== undefined) sent = goesOnFrom(sent, there)
    const which = whichWork({ text: '', mark: mark ?? '', sent }, there)
    if (which === 'gone') return gone()
    if (which === 'send') {
      await bring()
      return tell()
    }
    if (which === 'same') {
      sent = mark
      await inBrowser(note)
    }
    isTwo = which === 'two' || which === 'take'
    if (which === 'take' && there) {
      // Nothing was written here since, so a page without a change still shows what was kept. When this version of the app cannot read
      // what is there, the page stays as it is too, and the visitor sees that there is something else.
      const seen = stopped ? show(there.text) : changes === written ? show(there.text, true) : 'begun'
      if (seen === 'shown') await goOnWith(there)
    }
    tell()
  }

  /** The visitor has chosen in `two`. */
  async function chosen(which: 'here' | 'account') {
    if (!isTwo) return
    let there: Kept | null
    try {
      there = await look()
    } catch {
      isReached = false
      return tell() // nothing has changed, and the choice can be made again
    }
    if (stopped || hasSaidStop) return tell() // the user has stopped meanwhile, and wants nothing here
    if (which === 'account') {
      if (there && show(there.text, true) === 'shown') await goOnWith(there)
      if (!there) {
        isTwo = false
        return gone()
      }
      return tell()
    }
    const over = there?.mark ?? null
    changes++ // under a new mark, whatever this browser has written already: the portal takes no writing that is called like the last
    // First here. What this browser does not take is not sent either, and there is still something to choose.
    if (!isOnlyThere && !(await inBrowser(() => write(over)))) return tell()
    if (stopped || hasSaidStop) return tell()
    isTwo = false
    sent = over
    tell()
    await bring()
  }

  // A phone may close a page that is hidden without another word. (A server and most tests have no document.)
  globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) void writeNow().then(send) })

  return {
    state,
    button,

    /**
     * Call once when the page opens. When there is kept work, `put` gets its text and puts it on the page. It checks the text as
     * strictly as a file that somebody chose, and throws when it is none of this app's; it gives false when the user has begun
     * already, and then the page stays as it is. It may be called again, with `instead`: then the text takes the place of what is on
     * the page, because the user has chosen that, or because the page still shows this browser's work and the account has newer.
     *
     * It is over once the page shows what this browser has. With nothing here it waits for the account, and no longer than 3 seconds.
     */
    async open(put: (text: string, instead: boolean) => boolean): Promise<void> {
      take = put
      const opening = inBrowser(async () => {
        // No storage in this browser: nothing is kept here, and turning it on says so.
        const here = await shelf.read().catch(() => null)
        if (here) openHere(here)
        return here !== null
      })
      const meeting = at365 && inAccount(async () => {
        const there = await look().catch(() => undefined)
        await opening
        if (there !== undefined) await meet(there)
      })
      if (await opening || !meeting) return
      let limit: ReturnType<typeof setTimeout> | undefined
      await Promise.race([meeting, new Promise<void>((done) => { limit = setTimeout(done, ACCOUNT_WAIT_MS) })])
      clearTimeout(limit)
    },

    /**
     * The user wants it: the work is written at once, and after every change. `yesTo` is the button whose question the user said yes to.
     * Give it, because the account may answer in between, and a yes to "keep on this device" is none to sending the work.
     */
    turnOn(yesTo: 'keep' | 'keepBoth' = isReached ? 'keepBoth' : 'keep') {
      if (stopped !== 'off') return Promise.resolve()
      stopped = null
      hasSaidStop = false
      // Nothing yet, also when the account still has a copy: whether that is this page's own or another's, the sending finds out.
      sent = yesTo === 'keepBoth' ? null : undefined
      changes++
      tell()
      // Asks the browser not to clear it when the disk is full. Whatever it answers, the work is written.
      navigator.storage?.persist?.().catch(() => {})
      return writeNow().then(() => void send())
    },

    /**
     * Deletes the nearest copy, and nothing else. The work on the page stays. `yesTo` is as for `turnOn`: a yes to "remove from this
     * device", which promises that the account's stays, is none to deleting the last copy. Does nothing while nothing is kept.
     */
    async turnOff(yesTo?: Exclude<KeptButton, 'keep' | 'keepBoth'>): Promise<void> {
      const asked = yesTo ?? button()
      if (asked === 'keep' || asked === 'keepBoth') return
      clearTimeout(timer)
      // What is this browser's alone goes at once, also while something is on its way to the account.
      if (asked === 'forget') return inBrowser(removeHere)
      return inAccount(async () => {
        // Pressed twice, and the first time has done it: then the button is another by now.
        if (asked === 'forgetAccount') return button() === asked ? removeThere() : undefined
        if (!isOnlyThere) return leaveItThere()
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
    async choose(which: 'here' | 'account'): Promise<void> {
      // Pressed twice: the second is no answer to what may have become of the account since.
      if (!isTwo || isChoosing) return
      isChoosing = true
      hasSaidStop = false // a choice is a new yes
      await inAccount(() => chosen(which)).finally(() => { isChoosing = false })
    },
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
