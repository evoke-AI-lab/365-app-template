// Work that stays until the next visit, for a user who asked for it. First in this browser (lib/browser-shelf.ts): one database for
// each app, and in it one place for each user (lib/place.ts). And in the user's 365 account as well, where the portal keeps work for
// the app (lib/portal-shelf.ts), so that the same user finds it on another device. Both are a convenience and no safe:
// - every app under 365 has the same web address, so the scripts of all of them can read and delete what lies here or there;
// - the browser may clear its copy, Safari after 7 days in which nobody touched the site.
// So it is off until the user turns it on, nothing private goes in, and the app still offers its work as a file.

/**
 * - `off`: nothing is kept, here or there, as far as this page knows.
 * - `unseen`: the account says that it has work from this app, and has not given it yet: this page has nothing of it, or an older version.
 *   It asks again by itself. Nothing is sent, and a user who wants to keep what they write meanwhile keeps it in this browser.
 * - `left`: the user has stopped, and as far as this page knows the account still has work from this app, this page's own or another
 *   device's. Nothing is sent before a new yes.
 * - `saving`: the last change is not written yet.
 * - `kept`: it is, in this browser. `both`: and the account has the same. `account`: the account has it, and this browser no copy.
 * - `two`: the account has other work than this page, from another device. This browser goes on keeping its own, and nothing is sent
 *   until the visitor has chosen: `choose`.
 * - `failed`: the browser did not take it: no room, or no storage in a private window. Or the account did not, and there is no copy
 *   here. The next change tries again.
 * - `elsewhere`: another tab has changed or deleted what is kept. This page writes no more, so that neither loses its work unseen.
 * - `unreadable`: what is kept is not this app's work, or an older form of it. It stays as it is until the user deletes it.
 */
export type KeptState = 'off' | 'unseen' | 'left' | 'saving' | 'kept' | 'both' | 'account' | 'two' | 'failed' | 'elsewhere' | 'unreadable'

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

/** What is there, by its mark and without its text. null: nothing. */
export type Version = { mark: string | null }

/** The second place, which the user's other devices reach too. Each of these fails when there is no answer, or a refusal. */
export type Account = {
  /** `off`: this app keeps nothing there. */
  look(): Promise<'off' | Version>
  /** With its text, which may be long: only for who shows or compares it. null: nothing is there. */
  read(): Promise<Kept | null>
  /** As on the shelf, but for the answer: true, or what is there instead. Fails when it is refused for any other reason. */
  replace(over: string | null, kept: Kept): Promise<true | Version>
  /** Deletes the version `over`, and answers as `replace` does. Without one, whatever is there. */
  clear(over?: string): Promise<true | Version>
}

export type Which = 'nothing' | 'here' | 'send' | 'same' | 'take' | 'gone' | 'account' | 'two'

/**
 * What became of the work since the last visit, by the mark of what lies in this browser and of what is `there`, in the account.
 * - `here`: on this device only, as the user wanted. `account`: there only, from another device.
 * - `same`: both have it. `send`: the account does not have the last changes. `take`: another device went on, and here nothing changed.
 * - `gone`: it was sent, and deleted there since. `two`: it was changed in both places.
 */
export function whichWork(here: Omit<Kept, 'text'> | null, there: string | null): Which {
  if (!here) return there === null ? 'nothing' : 'account'
  if (there === null) return here.sent === undefined ? 'here' : here.sent === null ? 'send' : 'gone'
  if (there === here.mark) return 'same'
  if (there === here.sent) return 'send'
  return here.mark === here.sent ? 'take' : 'two'
}

/** What a button does: a key of `keptWords` (lib/i18n.ts), and with `Ask` the question before it. */
export type KeptButton = 'keep' | 'keepBoth' | 'forget' | 'forgetHere' | 'forgetAccount'

/** So long after the last change it is written: not on every key, and soon enough for somebody who closes the lid. */
const PAUSE_MS = 1000
/**
 * So long after a change the account gets it, with all that came since. A writing there costs money, and this browser has the work.
 * And so long after no answer it is asked again, at the soonest.
 */
export const ACCOUNT_PAUSE_MS = 30_000
/** With nothing in this browser, `open` is over after this, whether the account has answered or not. An answer that comes later counts. */
const ACCOUNT_WAIT_MS = 3000

/** A writing of the page's work: its mark, and the change up to which it has the work. Neither is ever set without the other. */
type Writing = { mark: string; at: number }
/** Before every change: of a version that does not have what the page shows. */
const NOT_THIS = -1
/** Another version than what the page shows, by its mark. null: none yet. */
const another = (mark: string | null) => ({ mark, at: NOT_THIS })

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
 * state or a button is another. Without an `account` the work stays in this browser only.
 */
export function keepWork(shelf: Shelf, text: () => string, changed: (state: KeptState) => void, account: Account | null = null) {
  /** Why this page writes nothing. null while it does. */
  let stopped: 'off' | 'elsewhere' | 'unreadable' | null = 'off'
  /** The user has said stop on this page, and has not said yes since. */
  let hasSaidStop = false
  /** How many changes there were. Work of the account that takes the place of what the page shows is one as well. */
  let changes = 0
  /** The copy in this browser, as this page has read or written it last. Another one there comes from another tab. */
  let here: Writing | null = null
  /** The last writing there failed. */
  let hasFailed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  /** null once the account has said that it keeps nothing for this app. */
  let at365 = account
  /** The version in the account from which the work of this page goes on, without a mark while there is none. null: not to be sent. */
  let there: { mark: string | null; at: number } | null = null
  /** The account answered when it was last asked. */
  let isReached = false
  /** When it did not, or refused. null: it did, or was not asked yet. */
  let missedAt: number | null = null
  /** A writing was sent, and no answer came. So it may be there. */
  let isUnanswered = false
  /** The account has something, as far as this page knows: this work, an older form of it, or other work. */
  let isThere = false
  /** The account has work that this page has not shown, because its text did not come. */
  let isUnseen = false
  /** The account has the work, and this browser no copy. */
  let isOnlyThere = false
  /** The account has other work, and the visitor has yet to choose. Or has chosen, and the account has not answered to that yet. */
  let isTwo = false, isChoosing = false
  /**
   * More versions from which the work of this page goes on, besides `there`: of writings whose answer never came, and of what the account
   * had when the user stopped. When it has one of them, that is no quarrel.
   */
  const earlier = new Set<string>()
  let sendTimer: ReturnType<typeof setTimeout> | undefined
  let askTimer: ReturnType<typeof setTimeout> | undefined

  // Two lines, so that nothing here waits for an answer from there. What needs both stands in the account's line and asks for its turn in
  // the browser's, never the other way round.
  const inBrowser = inTurn(), inAccount = inTurn()

  /** The last change is not written yet: in this browser, or in the account when there is no copy here. */
  const isWaiting = () => changes !== (isOnlyThere ? there : here)?.at
  /** This browser has older work than the version from which the page goes on. It is never sent: it would take the place of the newer. */
  const isBehind = () => there !== null && (here?.at ?? NOT_THIS) < there.at

  function state(): KeptState {
    if (stopped === 'off') return isUnseen ? 'unseen' : hasSaidStop && isThere ? 'left' : 'off'
    if (stopped) return stopped
    if (hasFailed) return 'failed'
    if (isUnseen) return 'unseen'
    if (isTwo) return 'two'
    if (isWaiting()) return isOnlyThere && !at365 ? 'failed' : 'saving' // the account takes no more of this app, and nothing else has it
    if (isOnlyThere) return 'account'
    return isReached && here?.mark === there?.mark ? 'both' : 'kept'
  }

  /** The yes that the page asks for. The account is offered only while it answers, and takes this app's work. */
  const offer = (): 'keep' | 'keepBoth' => (isReached && at365 ? 'keepBoth' : 'keep')

  /** The button for the nearest copy. */
  function button(): KeptButton {
    if (isOnlyThere || state() === 'left') return 'forgetAccount'
    if (stopped === 'off') return offer()
    // "The work in your account stays" is promised only when the account has this work and answers.
    return isReached && there?.mark && !isTwo && !stopped && !isBehind() ? 'forgetHere' : 'forget'
  }

  /** All of them, in their order. Only who has stopped has two: a stop may have been a mistake, and it is not taken back by a deletion. */
  const buttons = (): KeptButton[] => (state() === 'left' ? [offer(), 'forgetAccount'] : [button()])

  let told = `${state()} ${buttons()}`
  function tell() {
    const now = `${state()} ${buttons()}`
    if (now === told) return
    told = now
    changed(state())
  }

  function stop(why: 'off' | 'elsewhere' | 'unreadable') {
    stopped = why
    tell()
  }

  /** Until a new yes. That goes on from what the account has now, unless the page has never shown it. Nor is it asked for any more. */
  function sendNoMore() {
    if (there?.mark && !isTwo && stopped !== 'unreadable') earlier.add(there.mark)
    there = null
    hasSaidStop = true
    isUnseen = false
    clearTimeout(askTimer)
  }

  /** This page keeps nothing any more. What the account has stays there, and the state goes on saying so. */
  function forget() {
    sendNoMore()
    here = null
    hasFailed = isOnlyThere = isTwo = false
    stop('off')
  }

  // ---------------------------------------------------------------- this browser

  /**
   * The only way into this browser. `here` is another one only once the browser has it. False when it did not take the work, or when
   * another tab was there first. `at`: the change up to which this work goes.
   */
  async function putHere(at: number, work: () => Kept): Promise<boolean> {
    let isOurs = false
    try {
      const kept = work()
      isOurs = await shelf.replace(here?.mark ?? null, kept)
      if (isOurs) {
        here = { mark: kept.mark, at }
        hasFailed = false
      } else stopped = 'elsewhere'
    } catch {
      hasFailed = true
    }
    tell()
    return isOurs
  }

  /** The copy in this browser, if it is still this page's own. Otherwise another tab was there, and this page stops. */
  async function readHere(): Promise<(Kept & Writing) | null> {
    if (stopped) return null
    const kept = await shelf.read()
    if (here && kept?.mark === here.mark) return { ...kept, at: here.at }
    stop('elsewhere')
    return null
  }

  /** `over`: what the account had last, for the next visit to know. True once this browser has the last change. */
  async function write(over = there): Promise<boolean> {
    if (stopped || isOnlyThere || !isWaiting()) return false
    const isHere = await putHere(changes, () => ({ text: text(), mark: newMark(), sent: over?.mark }))
    if (isHere) sendLater()
    return isHere
  }

  function writeNow() {
    clearTimeout(timer)
    return inBrowser(() => write())
  }

  /**
   * The browser remembers what the account had last. When it does not, the next visit finds it out by the marks. Older work gets no such
   * note: the next visit would send it.
   */
  async function note() {
    if (here && !isBehind()) await shelf.noteSent(here.mark, there?.mark).catch(() => {})
  }

  /**
   * The page shows the account's work now, and goes on from it. This browser gets it in the place of its own, unless it has no copy.
   * Without room for it the older work stays here, and the state is `failed` until a writing succeeds.
   */
  async function goOnWith(found: Kept) {
    stopped = null
    isTwo = false
    earlier.clear()
    const at = isOnlyThere ? changes : ++changes
    there = { mark: found.mark, at }
    if (isOnlyThere) return
    await inBrowser(async () => {
      if (stopped || (here && here.at >= at)) return // a later change is written already
      await putHere(at, () => ({ ...found, sent: found.mark }))
    })
  }

  /** Deletes the copy in this browser, whichever tab wrote it. */
  async function removeHere() {
    if (stopped === 'off') return // pressed twice, and the first time has done it
    clearTimeout(timer)
    try {
      await shelf.clear()
    } catch {
      if (here) { // it is still there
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
    missedAt = null
    isUnanswered = false
    isThere = hasWork
    if (!hasWork) isUnseen = false
  }

  /** It has not, or it has refused. */
  function missed() {
    isReached = false
    missedAt = Date.now()
  }

  /** What is there, by its mark. Fails as well when nothing is kept there for this app, and then it is not asked again. */
  async function look(): Promise<Version> {
    const found = at365 ? await at365.look() : 'off'
    if (found === 'off') {
      at365 = null
      isUnseen = false // and it will not come any more
      tell()
      throw new Error('This app keeps nothing in the account')
    }
    heard(found.mark !== null)
    return found
  }

  /** What is there, with its text. */
  async function readThere(): Promise<Kept | { mark: null }> {
    if (!at365) throw new Error('This app keeps nothing in the account')
    const found = await at365.read()
    heard(found !== null)
    isUnseen = false
    return found ?? { mark: null }
  }

  function sendLater() {
    if (at365 && there) sendTimer ??= setTimeout(send, ACCOUNT_PAUSE_MS)
  }

  const send = () => inAccount(bring)

  /** What the account does not have yet, or null. What lies in this browser goes there as it is, with the same mark. */
  async function workToSend(): Promise<(Kept & Writing) | null> {
    if (isOnlyThere) return isWaiting() ? { text: text(), mark: newMark(), at: changes } : null
    return !here || here.mark === there?.mark || isBehind() ? null : inBrowser(readHere)
  }

  /** Of a version that the account has: the work of this page goes on from it. */
  const isEarlier = (mark: string | null) => mark !== null && earlier.has(mark)

  /**
   * Writes `work` over what this page knows to be there. Gives `same` when it is there now, and otherwise what has happened to it, by what
   * the account says with each refusal: `send` when it could still be sent, but the user has stopped meanwhile. It tries twice, because
   * the last writing of this page may have arrived without an answer.
   */
  async function replaceThere(at: Account, over: string | null, work: Kept): Promise<Which> {
    let sent = over
    for (let tries = 0; tries < 2; tries++) {
      const found = await at.replace(sent, work)
      if (found === true) return 'same'
      heard(found.mark !== null)
      if (isEarlier(found.mark)) sent = found.mark
      const which = whichWork({ mark: work.mark, sent }, found.mark)
      if (which !== 'send' || there?.mark !== over) return which
    }
    throw new Error('The account changes at this moment')
  }

  /** Brings the account what it does not have yet. The user may stop, and begin again, before it answers. */
  async function bring() {
    clearTimeout(sendTimer)
    sendTimer = undefined
    if (!at365 || stopped || isTwo || isUnseen || !there) return
    const over = there.mark
    let work: (Kept & Writing) | null = null, which: Which
    try {
      work = await workToSend()
      if (!work) return
      which = await replaceThere(at365, over, work)
    } catch {
      if (work) {
        earlier.add(work.mark)
        isUnanswered = true
      }
      missed()
      if (isOnlyThere) hasFailed = true
      return tell()
    }
    heard(which !== 'gone')
    if (isOnlyThere) hasFailed = false
    if (which === 'gone' && there?.mark === over) return gone()
    if (which === 'gone' || which === 'send') return tell()
    if (which === 'two') isTwo = state() !== 'left'
    else {
      earlier.clear()
      earlier.add(work.mark)
      // After a stop it is not there, and stays so: what comes now was sent before.
      if (there) there = { mark: work.mark, at: work.at }
      if (!isOnlyThere) await inBrowser(note)
      else if (isWaiting()) sendLater()
    }
    tell()
  }

  /** The work was deleted at 365. What is here stays, and is not sent again by itself: nobody has said yes to that. */
  async function gone() {
    if (isOnlyThere) return forget()
    there = null
    isTwo = false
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
    if (stopped || isTwo || !here || here.mark !== there?.mark) return
    try {
      const found = await readThere()
      if (found.mark === null) return await gone()
      await inBrowser(async () => {
        const kept = await readHere()
        if (!kept) return
        if (found.mark === kept.mark && found.text === kept.text) {
          await shelf.clear()
          there = here
          here = null
          isOnlyThere = true
        } else if (found.mark !== there?.mark || kept.mark === found.mark) isTwo = true
        // Otherwise the user has written on meanwhile. The account does not have that yet, so the copy stays.
      })
    } catch {
      missed() // or this browser did not answer: nothing was removed then either
    }
    if (isOnlyThere && isWaiting()) sendLater()
    tell()
  }

  /**
   * Deletes the version in the account that this page knows, and gives what is there after that: nothing, or what another device has sent
   * since. That may be the only copy of it, so it stays.
   */
  async function clearThere(at: Account): Promise<Version> {
    let over: string | undefined
    try {
      const { mark } = await look()
      if (mark === null || (mark !== there?.mark && !isEarlier(mark))) return { mark }
      over = mark
    } catch (e) {
      if (at365) throw e // no answer. Otherwise the app may keep no more there and the list names nothing, and the user can still delete
    }
    const answer = await at.clear(over)
    return answer === true ? { mark: null } : answer
  }

  /** The user wants the work in the account deleted. When something else is there, the page goes where it would go if it opened now. */
  async function removeThere() {
    if (!account) return
    let rest: Version
    try {
      rest = await clearThere(account)
    } catch {
      missed()
      return tell() // it is still there, and the state goes on saying so
    }
    heard(rest.mark !== null)
    if (rest.mark !== null) return see()
    if (isOnlyThere) forget()
    tell()
  }

  // ---------------------------------------------------------------- the page

  let take: (text: string, instead: boolean) => boolean = () => false
  /** The page has got a text. After a stop that may be nowhere else, also when the user has changed nothing. */
  let hasShown = false

  /** Puts a text on the page. `begun`: the user has begun already, and the page stays as it is. */
  function show(kept: string, instead = false): 'shown' | 'begun' | 'unreadable' {
    if (hasShown && !instead) return 'begun'
    try {
      if (!take(kept, instead)) return 'begun'
      hasShown = true
      return 'shown'
    } catch {
      return 'unreadable' // it stays where it is: a later version of the app may read it
    }
  }

  function openHere({ text: its, mark, sent }: Kept) {
    if (!isReached) isThere = account !== null && typeof sent === 'string' // a guess, until the account answers
    const seen = show(its)
    if (seen === 'begun') { // what the user has begun goes on from nothing
      here = { mark, at: NOT_THIS }
      return stop('elsewhere')
    }
    here = { mark, at: changes }
    there = sent === undefined ? null : sent === mark ? here : another(sent)
    if (seen === 'unreadable') return stop(seen)
    earlier.add(mark) // the last visit may have sent it, and never heard of it
    stopped = null
    tell()
  }

  function openThere({ text: its, mark }: Kept) {
    isOnlyThere = true
    const seen = show(its, there?.at === changes) // in the place of an older version, if the page shows one without a change
    there = { mark, at: seen === 'shown' ? changes : NOT_THIS }
    isTwo = seen === 'begun'
    stopped = seen === 'unreadable' ? seen : null
    tell()
  }

  /**
   * Asks the account what it has, and goes on from that: when the page opens, and again when there was no answer. `opening`: what this
   * browser has is being shown, and comes first.
   */
  async function ask(opening?: Promise<unknown>): Promise<void> {
    const found = await look().catch(() => null)
    if (!found) missed()
    await opening
    if (found) return isUnseen && found.mark !== null ? see() : meet(found)
    if (isUnseen) askLater()
    tell()
  }

  /** Once more after no answer, and no sooner than ACCOUNT_PAUSE_MS after it. */
  function askLater() {
    if (missedAt === null || !at365) return
    clearTimeout(askTimer)
    askTimer = setTimeout(() => inAccount(askAgain), Math.max(0, missedAt + ACCOUNT_PAUSE_MS - Date.now()))
  }
  async function askAgain() {
    if (missedAt === null || stopped === 'elsewhere') return // it has answered to something else meanwhile, or another tab goes on
    if (Date.now() < missedAt + ACCOUNT_PAUSE_MS) return askLater() // or has not, once more
    await ask()
  }

  /** The account has what this page has not shown, and is asked for it. Without an answer the state is `unseen`, until one comes. */
  async function see(): Promise<void> {
    const hadStopped = hasSaidStop // then the user has pressed on the account's work since, and what is there concerns them again
    isReached = false // until it has given its text: what the page shows is not what is there
    tell()
    const kept = await readThere().catch(() => null)
    if (hadStopped) hasSaidStop = false
    if (kept) return meet(kept) // the user may have gone on meanwhile
    missed()
    if (!hasSaidStop) {
      isUnseen = true
      if (isOnlyThere) { // what the page shows is nowhere any more, as on a page that opens without a copy here
        isOnlyThere = hasFailed = false
        stopped = 'off'
      }
      askLater()
    }
    tell()
  }

  /** After a stop: a writing that was never answered may have arrived, so the page looks once. Reading needs no yes. */
  async function findOut() {
    if (!isUnanswered) return
    await look().catch(missed)
    tell()
  }

  /** The account has answered to `ask`. That may take a while, and the user has not waited for it. */
  async function meet(found: Version | Kept): Promise<void> {
    if (hasSaidStop || stopped === 'elsewhere') return tell()
    if (there && there.mark !== found.mark && isEarlier(found.mark)) there = another(found.mark)
    // Without a copy here, what the page shows stands for it as long as nothing was changed.
    const own = isOnlyThere && !isWaiting() ? there : here
    const isNothing = stopped === 'off' || (isOnlyThere && stopped === 'unreadable')
    const which = whichWork(isNothing ? null : { mark: own?.mark ?? '', sent: there?.mark }, found.mark)
    // Nothing was written here since, so a page without a change still shows nothing of the user's, or what was kept.
    if (which === 'account' || (which === 'take' && (stopped !== null || !isWaiting()))) {
      if (!('text' in found)) return see()
      if (which === 'account') return openThere(found)
      // When this version of the app cannot read it, the page stays as it is, and the visitor sees that there is something else.
      isTwo = true
      if (show(found.text, stopped === null) === 'shown') await goOnWith(found)
      return tell()
    }
    if (which === 'gone') return gone()
    if (which === 'send') {
      await bring()
      return tell()
    }
    if (which === 'same' && !isOnlyThere) {
      there = here
      await inBrowser(note)
    }
    isTwo = which === 'two' || which === 'take'
    if (isOnlyThere) hasFailed = false // the account has answered, and there is something to choose
    tell()
  }

  /** The visitor has chosen in `two`. */
  async function chosen(which: 'here' | 'account') {
    if (!isTwo) return
    let found: Version | Kept
    try {
      const answer: Promise<Version | Kept> = which === 'account' ? readThere() : look()
      found = await answer
    } catch {
      missed()
      return tell() // nothing has changed, and the choice can be made again
    }
    if (stopped || hasSaidStop) return tell() // the user has stopped meanwhile, and wants nothing here
    if (which === 'account') {
      if ('text' in found) {
        if (show(found.text, true) === 'shown') await goOnWith(found)
        return tell()
      }
      return gone()
    }
    const over = another(found.mark)
    changes++ // under a new mark, whatever this browser has written already: the portal takes no writing that is called like the last
    // First here. What this browser does not take is not sent either, and there is still something to choose.
    if (!isOnlyThere && !(await inBrowser(() => write(over)))) return tell()
    if (stopped || hasSaidStop) return tell()
    isTwo = false
    there = over
    tell()
    await bring()
  }

  // A phone may close a page that is hidden without another word. Who comes back may have signed in again, or has a connection again.
  // (A server and most tests have no document.)
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.hidden) void writeNow().then(send)
    else askLater()
  })

  const its = {
    state,
    button,
    buttons,

    /**
     * Call once when the page opens. When there is kept work, `put` gets its text and puts it on the page. It checks the text as
     * strictly as a file that somebody chose, and throws when it is none of this app's; it gives false when the user has begun
     * already, and then the page stays as it is. It may be called again, with `instead`: then the text takes the place of what is on
     * the page, because the user has chosen that, or because the account has newer work and had everything that the page shows.
     *
     * It is over once the page shows what this browser has. With nothing here it waits for the account, and no longer than 3 seconds.
     */
    async open(put: (text: string, instead: boolean) => boolean): Promise<void> {
      take = put
      const opening = inBrowser(async () => {
        // No storage in this browser: nothing is kept here, and turning it on says so.
        const kept = await shelf.read().catch(() => null)
        if (kept) openHere(kept)
        return kept !== null
      })
      const meeting = at365 && inAccount(() => ask(opening))
      if (await opening || !meeting) return
      let limit: ReturnType<typeof setTimeout> | undefined
      await Promise.race([meeting, new Promise<void>((done) => { limit = setTimeout(done, ACCOUNT_WAIT_MS) })])
      clearTimeout(limit)
    },

    /**
     * The user wants it: the work is written at once, and after every change. `yesTo` is the button whose question the user said yes to.
     * Give it, because the account may answer in between, and a yes to "keep on this device" is none to sending the work. Nor is one to a
     * deletion, which is refused here too: not every caller has types.
     */
    turnOn(yesTo: 'keep' | 'keepBoth' = offer()): Promise<void> {
      if (stopped !== 'off' || (yesTo !== 'keep' && yesTo !== 'keepBoth')) return Promise.resolve()
      stopped = null
      hasSaidStop = false
      // Nothing yet, also when the account still has work: whether that is this page's own or another's, the sending finds out.
      there = yesTo === 'keepBoth' ? another(null) : null
      changes++
      tell()
      // Asks the browser not to clear it when the disk is full. Whatever it answers, the work is written.
      navigator.storage?.persist?.().catch(() => {})
      return writeNow().then(() => void send())
    },

    /**
     * Deletes the nearest copy, and nothing else. The work on the page stays. `yesTo` is as for `turnOn`: a yes to "remove from this
     * device", which promises that the account's stays, is none to deleting the last copy. In the account it deletes what this page knows:
     * when another device has gone on there, that work stays, and the page shows it or is in `two`. Does nothing while nothing is kept.
     */
    async turnOff(yesTo?: Exclude<KeptButton, 'keep' | 'keepBoth'>): Promise<void> {
      const asked = yesTo ?? button()
      if (asked === 'keep' || asked === 'keepBoth') return
      // What is this browser's alone goes at once, also while something is on its way to the account.
      if (asked === 'forget') return inBrowser(removeHere).then(() => void inAccount(findOut))
      const known = there?.mark
      return inAccount(async () => {
        // Pressed twice, and the first time has done it: then the button is another by now. Or the page has found another device's work
        // since the press. The yes was not to that.
        if (asked === 'forgetAccount') return button() === asked && there?.mark === known ? removeThere() : undefined
        if (!isOnlyThere) return leaveItThere()
      })
    },

    /** Does what one of `buttons` says, and nothing else, once the user has said yes to its question: `turnOn` or `turnOff`. */
    press(asked: KeptButton): Promise<void> {
      return asked === 'keep' || asked === 'keepBoth' ? its.turnOn(asked) : its.turnOff(asked)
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
  return its
}
