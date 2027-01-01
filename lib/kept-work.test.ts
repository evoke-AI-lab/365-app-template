import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isSafe, keepWork, whichWork, type Account, type Kept, type KeptButton, type KeptState, type Shelf, type Which } from '@/lib/kept-work'

/**
 * A user's place in one browser. Two pages with the same one are two tabs. `broken`: there is no storage at all. `room`: so many
 * writings more, and then the disk is full: it still reads and deletes. `busy`: not before this.
 */
function shelf() {
  const it = { there: null as Kept | null, writes: 0, broken: false, room: Infinity, busy: Promise.resolve() }
  async function use() {
    await it.busy
    if (it.broken) throw new Error('QuotaExceededError')
  }
  const its: Shelf = {
    async read() { await use(); return it.there },
    async replace(over, kept) {
      await use()
      if ((it.there?.mark ?? null) !== over) return false
      if (it.room < 1) throw new Error('QuotaExceededError')
      it.room--
      it.there = kept
      it.writes++
      return true
    },
    async clear() { await use(); it.there = null },
    async noteSent(mark, sent) { await use(); if (it.there?.mark === mark) it.there = { ...it.there, sent } },
  }
  return Object.assign(it, its)
}

/**
 * A user's 365 account, which every device of theirs reaches. `refuses`: it is full, or the sign-in has ended. `isOff`: the app does
 * not have the tick, and the user can still delete. `hidesWork`: it says that there is work, and does not give it. `losesAnswers`: it
 * stores, and the page never hears of it. `busy`: no answer before this.
 */
function account() {
  const it = {
    there: null as Kept | null, writes: 0, refuses: false, isOff: false, hidesWork: false, losesAnswers: false, busy: Promise.resolve(),
  }
  async function use() {
    await it.busy
    if (it.refuses) throw new Error('allowance_full')
  }
  const its: Account = {
    async look() { await use(); return it.isOff ? 'off' : { mark: it.there?.mark ?? null } },
    async read() {
      await use()
      if (it.isOff || it.hidesWork) throw new Error(it.isOff ? 'app_keeps_nothing' : 'store_unavailable')
      return it.there
    },
    async replace(over, { text, mark }) {
      await use()
      if (it.isOff || mark === over) throw new Error(it.isOff ? 'app_keeps_nothing' : 'invalid_request')
      if (it.there?.mark !== mark) {
        if ((it.there?.mark ?? null) !== over) return { mark: it.there?.mark ?? null }
        it.there = { text, mark }
        it.writes++
      }
      if (it.losesAnswers) throw new Error('no answer')
      return true
    },
    async clear(over) {
      await use()
      if (over !== undefined && it.there && it.there.mark !== over) return { mark: it.there.mark }
      it.there = null
      return true
    },
  }
  return Object.assign(it, its)
}

/** A page, and the user who writes on it. */
function page(on: Shelf, at365?: Account) {
  let text = '', hasBegun = false
  const states: KeptState[] = []
  const work = keepWork(on, () => text, (state) => states.push(state), at365)
  return {
    work, states, text: () => text,
    write(now: string) { text = now; hasBegun = true; work.change() },
    show(kept: string, instead?: boolean) { if (hasBegun && !instead) return false; text = kept; return true },
  }
}

/** The page is opened, and shows what was kept. It is not waited for an account that is held up. */
async function opened(on: Shelf, at365?: Account) {
  const tab = page(on, at365)
  void tab.work.open(tab.show)
  await settled()
  return tab
}

/** A page of a user who already keeps this work. */
async function keeping(on: Shelf, text: string, at365?: Account) {
  const tab = await opened(on, at365)
  tab.write(text)
  await tab.work.turnOn()
  await settled()
  return tab
}

/** For `open`: this version of the app cannot read what was kept. */
const notThisVersion = (): never => { throw new Error('Not this version') }

const pause = () => vi.advanceTimersByTimeAsync(1000)
/** Everything that waits for an answer, and for no clock, is done. */
const settled = () => vi.advanceTimersByTimeAsync(0)
/** Nothing comes back from this place until the function that it gives is called. */
function holdUp(place: { busy: Promise<void> }) {
  let free = () => {}
  place.busy = new Promise((done) => { free = done })
  return free
}
/** A page whose first sending is on its way to the account, until `answer` is called. */
async function onItsWay(text: string) {
  const browser = shelf(), at365 = account(), tab = await opened(browser, at365), answer = holdUp(at365)
  tab.write(text)
  await tab.work.turnOn()
  await settled()
  return { ...tab, browser, at365, answer }
}
/** Gives what hides the pages that are opened after it, as when the user goes to another app of their phone. `false`: they come back. */
function hideable() {
  const screen = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('document', screen)
  return async (hidden = true) => {
    screen.hidden = hidden
    screen.dispatchEvent(new Event('visibilitychange'))
    await settled()
  }
}
/** The browser has the last change, and half a minute later the account. */
const halfAMinute = () => vi.advanceTimersByTimeAsync(31_000)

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
    const hide = hideable(), browser = shelf(), { write } = await keeping(browser, '')
    write('read more')
    await hide()
    expect(browser.there?.text).toBe('read more')
    await pause()
    expect(browser.writes).toBe(2)
  })

  it('a change that comes while the last one is being written is written too', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, '')
    const written = holdUp(browser)
    write('one')
    await pause()
    write('two')
    written()
    await settled()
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

  it('a page that keeps nothing has nothing to stop, and deletes nothing that another tab keeps', async () => {
    const browser = shelf(), one = await opened(browser), two = await opened(browser)
    one.write('one')
    await one.work.turnOn()
    expect(two.work.button()).toBe('keep')
    await two.work.turnOff()
    expect([browser.there?.text, two.work.state()]).toEqual(['one', 'off'])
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
    await work.open(notThisVersion)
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

describe('whichWork', () => {
  it.each<[Omit<Kept, 'text'> | null, string | null, Which]>([
    [null, null, 'nothing'], [null, 'a', 'account'],
    [{ mark: 'a' }, null, 'here'], [{ mark: 'a' }, 'a', 'same'], [{ mark: 'a' }, 'b', 'two'],
    [{ mark: 'a', sent: null }, null, 'send'], [{ mark: 'a', sent: null }, 'a', 'same'], [{ mark: 'a', sent: null }, 'b', 'two'],
    [{ mark: 'b', sent: 'a' }, null, 'gone'], [{ mark: 'b', sent: 'a' }, 'b', 'same'], [{ mark: 'b', sent: 'a' }, 'a', 'send'],
    [{ mark: 'a', sent: 'a' }, 'b', 'take'], [{ mark: 'b', sent: 'a' }, 'c', 'two'],
  ])('here %j, in the account %j: %s', (here, there, which) => {
    expect(whichWork(here, there)).toBe(which)
  })
})

describe('keepWork with the user\'s 365 account', () => {
  it('says kept after a second and both after the account has it, and writes there once in 30 seconds', async () => {
    const browser = shelf(), at365 = account(), { work, write, states } = await keeping(browser, 'a goal', at365)
    expect(states).toEqual(['off', 'saving', 'kept', 'both']) // off again, because the button is another once the account has answered
    expect([at365.there, at365.writes]).toEqual([{ text: 'a goal', mark: browser.there?.mark }, 1])
    for (const text of ['r', 're', 'read']) { write(text); await pause() }
    expect([browser.there?.text, work.state(), at365.writes]).toEqual(['read', 'kept', 1])
    await halfAMinute()
    expect([at365.there?.text, work.state(), at365.writes]).toEqual(['read', 'both', 2])
    await halfAMinute()
    expect(at365.writes, 'without a change').toBe(2)
  })

  it('a second device shows the work, leaves no copy in its browser, and writes to the account', async () => {
    const at365 = account(), home = shelf()
    await keeping(shelf(), 'at school', at365)
    const { work, write, text } = await opened(home, at365)
    expect([text(), work.state(), work.button()]).toEqual(['at school', 'account', 'forgetAccount'])
    write('at home')
    expect(work.state()).toBe('saving')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['at home', 'account'])
    expect([home.there, home.writes]).toEqual([null, 0])
  })

  it('work that was kept on this device only is not sent when the app begins to keep work at 365', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'mine')
    const { work, write } = await opened(browser, at365)
    write('still mine')
    await halfAMinute()
    expect([browser.there?.text, work.state(), work.button(), at365.writes]).toEqual(['still mine', 'kept', 'forget', 0])
  })

  it('a yes to keeping it on this device is none to the account, also when that answers between the question and the yes', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await opened(browser, at365)
    write('mine')
    expect(work.button()).toBe('keepBoth')
    await work.turnOn('keep')
    await halfAMinute()
    expect([browser.there?.text, work.state(), at365.writes]).toEqual(['mine', 'kept', 0])
  })

  /** At home the user went on with what was sent from school, where nothing was changed since. */
  async function wentOnAtHome() {
    const at365 = account(), school = shelf()
    await keeping(school, 'start', at365)
    const home = await opened(shelf(), at365)
    home.write('start, and an hour at home')
    await halfAMinute()
    return { at365, school }
  }

  it.each(['this browser', 'the account'])('says only that this browser has the work while the newer work of another device is still being read (%s answers first)', async (first) => {
    const { at365, school } = await wentOnAtHome(), { read } = at365
    let answer = () => {}
    at365.read = () => new Promise((done) => { answer = () => done(read()) })
    const second = holdUp(first === 'the account' ? school : at365), tab = await opened(school, at365)
    second()
    await settled()
    expect([tab.text(), tab.work.state(), tab.states.at(-1)]).toEqual(['start', 'kept', 'kept'])
    answer()
    await settled()
    expect([tab.text(), tab.work.state()]).toEqual(['start, and an hour at home', 'both'])
  })

  /** At school the last change did not reach the account any more, and at home the user went on with what was there. */
  async function twoDevices() {
    const at365 = account(), school = shelf(), monday = await keeping(school, 'start', at365)
    at365.refuses = true
    monday.write('at school')
    await halfAMinute()
    at365.refuses = false
    const home = await opened(shelf(), at365)
    home.write('at home')
    await halfAMinute()
    return { at365, school, tab: await opened(school, at365) }
  }

  it.each([['here', 'at school, later'], ['account', 'at home']] as const)(
    'two devices: nothing is sent until the visitor chooses, and either choice leaves both places the same (%s)',
    async (choice, chosen) => {
      const { at365, school, tab } = await twoDevices()
      expect([tab.text(), tab.work.state()]).toEqual(['at school', 'two'])
      tab.write('at school, later')
      await halfAMinute()
      expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at school, later', 'at home', 'two'])
      await tab.work.choose(choice)
      expect([tab.text(), school.there?.text, at365.there?.text, tab.work.state()]).toEqual([chosen, chosen, chosen, 'both'])
      expect(school.there).toMatchObject({ mark: at365.there?.mark, sent: at365.there?.mark })
      tab.write('and on')
      await halfAMinute()
      expect([at365.there?.text, tab.work.state()]).toEqual(['and on', 'both'])
    },
  )

  it('a choice that the account does not hear changes nothing, and can be made again', async () => {
    const { at365, school, tab } = await twoDevices()
    at365.refuses = true
    for (const choice of ['here', 'account'] as const) {
      await tab.work.choose(choice)
      expect([tab.text(), school.there?.text, at365.there?.text, tab.work.state()], choice).toEqual(['at school', 'at school', 'at home', 'two'])
    }
  })

  it('the choice of work that was deleted in the meantime leaves the page as it is, and nothing to choose', async () => {
    const { at365, school, tab } = await twoDevices()
    at365.there = null
    await tab.work.choose('account')
    expect([tab.text(), school.there?.text, at365.there, tab.work.state()]).toEqual(['at school', 'at school', null, 'kept'])
  })

  it('without room in this browser the choice of its work sends nothing, and can be made again once there is room', async () => {
    const { at365, school, tab } = await twoDevices()
    tab.write('at school, later')
    school.room = 0
    await tab.work.choose('here')
    expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at school', 'at home', 'failed'])
    school.room = Infinity
    tab.write('at school, last')
    await halfAMinute()
    expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at school, last', 'at home', 'two'])
    await tab.work.choose('here')
    expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at school, last', 'at school, last', 'both'])
  })

  it('a second press on a choice writes nothing over what another device has sent in between', async () => {
    const { at365, tab } = await twoDevices(), { replace } = at365
    at365.replace = (over, kept) => {
      Object.assign(at365, { replace, there: { text: 'at home, later', mark: 'later' } })
      return replace(over, kept)
    }
    await Promise.all([tab.work.choose('here'), tab.work.choose('here')])
    expect([at365.there?.text, tab.work.state()]).toEqual(['at home, later', 'two'])
  })

  it.each(['here', 'account'] as const)('a choice is a new yes, also after a stop that this browser did not take (%s)', async (choice) => {
    const { at365, school, tab } = await twoDevices()
    school.broken = true
    await tab.work.turnOff()
    school.broken = false
    tab.write('at school, later')
    await halfAMinute()
    expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at school, later', 'at home', 'two'])
    await tab.work.choose(choice)
    const chosen = choice === 'here' ? 'at school, later' : 'at home'
    expect([tab.text(), school.there?.text, at365.there?.text, tab.work.state()]).toEqual([chosen, chosen, chosen, 'both'])
  })

  it('a user who stops before the account has answered to the choice keeps nothing on this device, and the page stays as it is', async () => {
    const { at365, school, tab } = await twoDevices(), answer = holdUp(at365)
    void tab.work.choose('account')
    await settled()
    void tab.work.turnOff()
    await settled()
    answer()
    await settled()
    expect([tab.text(), school.there, at365.there?.text, tab.work.state()]).toEqual(['at school', null, 'at home', 'left'])
  })

  it('what the user writes while the chosen work is being stored here is kept too', async () => {
    const { at365, school, tab } = await twoDevices(), written = holdUp(school)
    tab.write('at school, later')
    await pause()
    void tab.work.choose('account')
    await settled()
    expect(tab.text()).toBe('at home')
    tab.write('at home, and more')
    written()
    await halfAMinute()
    expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['at home, and more', 'at home, and more', 'both'])
  })

  it('nor does the chosen work take the place of what the user has written on it since, in this browser', async () => {
    const { school, tab } = await twoDevices(), written = holdUp(school)
    for (const text of ['at school, later', 'at school, last']) { tab.write(text); await pause() } // one is being written, and one waits
    void tab.work.choose('account')
    await settled()
    tab.write('at home, and more')
    written()
    await settled()
    expect([tab.text(), school.there?.text]).toEqual(['at home, and more', 'at home, and more'])
  })

  it('the other device went on, and nothing was changed here: the next visit shows that, and keeps it here too', async () => {
    const { at365, school } = await wentOnAtHome(), { work, text } = await opened(school, at365)
    expect([text(), school.there?.text, work.state()]).toEqual(['start, and an hour at home', 'start, and an hour at home', 'both'])
  })

  describe('a browser without room for the account\'s work, which the page shows', () => {
    async function another() {
      const { at365, school } = await wentOnAtHome()
      school.room = 0
      const hide = hideable()
      return { at365, school, hide, tab: await opened(school, at365) }
    }
    async function chosen() {
      const { at365, school } = await twoDevices(), hide = hideable(), tab = await opened(school, at365)
      school.room = 0
      await tab.work.choose('account')
      return { at365, school, hide, tab }
    }

    it.each([['from another device', another], ['by choice', chosen]])('does not send its older work over that when the page is hidden (%s)', async (_, showing) => {
      const { at365, school, hide, tab } = await showing(), older = school.there?.text, newer = at365.there?.text
      expect([tab.text(), tab.work.state()]).toEqual([newer, 'failed'])
      await hide()
      await halfAMinute()
      expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual([older, newer, 'failed'])
      const home = await opened(shelf(), at365)
      expect(home.text()).toBe(newer)
    })

    it.each([['from another device', another], ['by choice', chosen]])('has the next change in both places once there is room again (%s)', async (_, showing) => {
      const { at365, school, tab } = await showing()
      tab.write('no room for this')
      await halfAMinute()
      expect([at365.writes, tab.work.state()]).toEqual([2, 'failed'])
      school.room = Infinity
      tab.write('and more')
      await halfAMinute()
      expect([school.there?.text, at365.there?.text, tab.work.state()]).toEqual(['and more', 'and more', 'both'])
    })

    it('does not send it either when a writing from before the choice still found room', async () => {
      const { at365, school } = await twoDevices(), hide = hideable(), tab = await opened(school, at365), written = holdUp(school)
      school.room = 1
      tab.write('at school, later')
      await pause()
      void tab.work.choose('account')
      await settled()
      written()
      await settled()
      expect([tab.text(), school.there?.text, tab.work.state()]).toEqual(['at home', 'at school, later', 'failed'])
      await hide()
      expect(at365.there?.text).toBe('at home')
    })

    it('lets the user delete the older work here, and says that the account still has its own', async () => {
      const { at365, school, tab } = await another()
      expect(tab.work.button()).toBe('forget')
      await tab.work.turnOff()
      expect([school.there, at365.there?.text, tab.work.state()]).toEqual([null, 'start, and an hour at home', 'left'])
    })
  })

  it('an answer that was lost is no quarrel: the next visit knows its own work', async () => {
    const browser = shelf(), at365 = account()
    at365.losesAnswers = true
    const first = await keeping(browser, 'a goal', at365)
    expect([first.work.state(), at365.there?.text]).toEqual(['kept', 'a goal'])
    at365.losesAnswers = false
    const next = await opened(browser, at365)
    expect([next.work.state(), at365.writes, browser.there?.sent]).toEqual(['both', 1, at365.there?.mark])
  })

  it('nor is it one for the page that goes on, however many answers were lost', async () => {
    const at365 = account(), browser = shelf(), device = shelf()
    at365.losesAnswers = true
    const { work, write } = await keeping(browser, 'one', at365) // stored
    at365.refuses = true
    write('two')
    await halfAMinute() // not stored
    Object.assign(at365, { refuses: false, losesAnswers: false })
    write('three')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['three', 'both'])

    const second = await opened(device, at365)
    at365.losesAnswers = true
    second.write('four')
    await halfAMinute()
    expect(second.work.state(), 'there is no copy here').toBe('failed')
    at365.losesAnswers = false
    second.write('five')
    await halfAMinute()
    expect([at365.there?.text, second.work.state()]).toEqual(['five', 'account'])
  })

  it('what another device sends between the two tries of this page is something to choose, and is not asked for', async () => {
    const at365 = account(), { work, write } = await keeping(shelf(), 'one', at365), { replace } = at365
    at365.losesAnswers = true
    write('two')
    await halfAMinute() // stored
    at365.losesAnswers = false
    const look = vi.spyOn(at365, 'look')
    at365.replace = async (over, kept) => {
      const answer = await replace(over, kept)
      Object.assign(at365, { replace, there: { text: 'at home', mark: 'home' } })
      return answer
    }
    write('three')
    await halfAMinute()
    expect([at365.there?.text, work.state(), look.mock.calls.length]).toEqual(['at home', 'two', 0])
  })

  it.each([{ refuses: true }, { isOff: true }])('the account refuses, or the tick is gone: kept, and nothing is lost (%j)', async (trouble) => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365)
    Object.assign(at365, trouble)
    write('read more')
    await halfAMinute()
    expect([browser.there?.text, work.state()]).toEqual(['read more', 'kept'])
    const next = await opened(browser, at365)
    expect([next.text(), next.work.state(), next.work.button()]).toEqual(['read more', 'kept', 'forget'])
    Object.assign(at365, { refuses: false, isOff: false })
    const later = await opened(browser, at365)
    expect([later.text(), at365.there?.text, later.work.state()]).toEqual(['read more', 'read more', 'both'])
  })

  it('the page shows what is here without waiting for the account, and when that does not answer the next change tries again', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'a goal', at365)
    const answer = holdUp(at365), { work, text, write } = await opened(browser, at365)
    expect([text(), work.state()]).toEqual(['a goal', 'kept'])
    at365.refuses = true
    answer()
    await halfAMinute()
    expect([text(), work.state()]).toEqual(['a goal', 'kept'])
    at365.refuses = false
    write('read more')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['read more', 'both'])
  })

  it('a user who writes before the account has answered goes on with the work, and it is no quarrel with another tab or device', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'a goal', at365)
    const answer = holdUp(at365), { work, write } = await opened(browser, at365)
    write('read more')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['read more', 'kept'])
    answer()
    await halfAMinute()
    expect([browser.there?.text, at365.there?.text, work.state()]).toEqual(['read more', 'read more', 'both'])
  })

  it('nor is it one when the last visit never heard that its work had arrived', async () => {
    const browser = shelf(), at365 = account()
    at365.losesAnswers = true
    await keeping(browser, 'a goal', at365)
    at365.losesAnswers = false
    const answer = holdUp(at365), { work, write } = await opened(browser, at365)
    write('read more')
    await pause()
    answer()
    await halfAMinute()
    expect([browser.there?.text, at365.there?.text, work.state()]).toEqual(['read more', 'read more', 'both'])
  })

  it('the other device went on, and the account answers late: an untouched page shows that', async () => {
    const { at365, school } = await wentOnAtHome(), answer = holdUp(at365), { work, text } = await opened(school, at365)
    await vi.advanceTimersByTimeAsync(20_000)
    expect([text(), work.state()]).toEqual(['start', 'kept'])
    answer()
    await settled()
    expect([text(), school.there?.text, work.state()]).toEqual(['start, and an hour at home', 'start, and an hour at home', 'both'])
  })

  it.each([0, 1000])('the other device went on, and the user here too before the account answered: they choose (%i ms after the change)', async (since) => {
    const { at365, school } = await wentOnAtHome(), answer = holdUp(at365), { work, text, write } = await opened(school, at365)
    write('start, and a minute at school')
    await vi.advanceTimersByTimeAsync(since)
    answer()
    await halfAMinute()
    expect([text(), school.there?.text, at365.there?.text, work.state()])
      .toEqual(['start, and a minute at school', 'start, and a minute at school', 'start, and an hour at home', 'two'])
  })

  it('with nothing here the opening is over after 3 seconds, and work that comes later is still shown on an untouched page', async () => {
    const at365 = account()
    await keeping(shelf(), 'a long story', at365)
    const answer = holdUp(at365), { work, show, text, write } = page(shelf(), at365), over = vi.fn()
    void work.open(show).then(over)
    await vi.advanceTimersByTimeAsync(2999)
    expect(over).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(over).toHaveBeenCalled()
    expect([text(), work.state()]).toEqual(['', 'off'])
    await vi.advanceTimersByTimeAsync(20_000)
    answer()
    await settled()
    expect([text(), work.state()]).toEqual(['a long story', 'account'])
    write('a longer story')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['a longer story', 'account'])
  })

  it.each([false, true])('a user who has begun on an empty page chooses when the account\'s work comes late (turned on here meanwhile: %s)', async (isOn) => {
    const browser = shelf(), at365 = account()
    await keeping(shelf(), 'yesterday', at365)
    const answer = holdUp(at365), { work, write, text } = await opened(browser, at365)
    write('today')
    if (isOn) await work.turnOn('keep')
    answer()
    await halfAMinute()
    expect([text(), browser.there?.text, at365.there?.text, work.state()]).toEqual(['today', isOn ? 'today' : undefined, 'yesterday', 'two'])
    await work.choose('account')
    expect([text(), browser.there?.text, at365.there?.text, work.state()]).toEqual(['yesterday', isOn ? 'yesterday' : undefined, 'yesterday', isOn ? 'both' : 'account'])
  })

  it('a user who stops before the account has answered to the opening sees nothing of it on the page, only that it is there', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'mine')
    await keeping(shelf(), 'at home', at365)
    const answer = holdUp(at365), { work, text } = await opened(browser, at365)
    await work.turnOff()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
    answer()
    await settled()
    expect([text(), browser.there, work.state(), work.button()]).toEqual(['mine', null, 'left', 'forgetAccount'])
  })

  it('the account is no reason to wait: this browser has each change after a second, also while nothing comes back from there', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365)
    at365.busy = new Promise(() => {})
    write('one')
    await halfAMinute()
    write('two')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['two', 'kept'])
  })

  it('a page that is hidden writes to the account without the pause, also when there is no copy here', async () => {
    const hide = hideable(), browser = shelf(), at365 = account(), first = await keeping(browser, 'start', at365)
    first.write('from the first')
    await hide()
    expect([browser.there?.text, at365.there?.text]).toEqual(['from the first', 'from the first'])
    const device = shelf(), second = await opened(device, at365)
    second.write('from the second')
    await hide()
    expect(at365.there?.text).toBe('from the second')
    expect([device.there, device.writes], 'its user never asked for a copy there').toEqual([null, 0])
  })

  it('removing from this device leaves the account\'s, and deleting there is a second step', async () => {
    const browser = shelf(), at365 = account(), { work, text } = await keeping(browser, 'a goal', at365)
    expect([work.state(), work.button()]).toEqual(['both', 'forgetHere'])
    await work.turnOff()
    expect([browser.there, at365.there?.text, work.state(), work.button()]).toEqual([null, 'a goal', 'account', 'forgetAccount'])
    await work.turnOff()
    expect([browser.there, at365.there, work.state(), work.button()]).toEqual([null, null, 'off', 'keepBoth'])
    expect(text()).toBe('a goal')
  })

  it('pressed twice, the button removes the copy on this device and not the account\'s as well', async () => {
    const browser = shelf(), at365 = account(), { work } = await keeping(browser, 'a goal', at365)
    await Promise.all([work.turnOff(), work.turnOff()])
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'account'])
  })

  it('a user who stops while the work is on its way loses the copy here at once, and is told when it has arrived in the account', async () => {
    const { browser, at365, work, write, answer } = await onItsWay('a goal')
    expect([work.state(), work.button()]).toEqual(['kept', 'forget'])
    void work.turnOff()
    await settled()
    expect([browser.there, work.state()]).toEqual([null, 'off'])
    write('a goal, and more')
    answer()
    await settled()
    expect([browser.there, at365.there?.text, work.state(), work.button()]).toEqual([null, 'a goal', 'left', 'forgetAccount'])
    write('a goal, and much more')
    await halfAMinute()
    expect([browser.there, at365.there?.text, work.state()], 'nobody has said yes to sending that').toEqual([null, 'a goal', 'left'])
    await work.turnOff()
    expect([browser.there, at365.there, work.state(), work.button()]).toEqual([null, null, 'off', 'keepBoth'])
  })

  it('a user who stops while the account does not answer is told that it still has the work, and can delete it there later', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'a goal', at365)
    at365.refuses = true
    const { work } = await opened(browser, at365)
    expect([work.state(), work.button()]).toEqual(['kept', 'forget'])
    await work.turnOff()
    expect([browser.there, work.state(), work.button()]).toEqual([null, 'left', 'forgetAccount'])
    await work.turnOff()
    expect([at365.there?.text, work.state()], 'not deleted').toEqual(['a goal', 'left'])
    at365.refuses = false
    await work.turnOff()
    expect([at365.there, work.state()]).toEqual([null, 'off'])
  })

  it('a yes to "stop keeping" is told that the account has the work, when that has arrived between the question and the yes', async () => {
    const { browser, at365, work, write, answer } = await onItsWay('a goal')
    expect(work.button()).toBe('forget')
    answer()
    await settled()
    expect(work.state()).toBe('both')
    await work.turnOff('forget')
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'left'])
  })

  it.each<[string, (at365: ReturnType<typeof account>) => void, [string | undefined, KeptState]]>([
    ['is as it was left: it goes on from that', () => {}, ['a goal, and more', 'both']],
    ['is gone: it is sent anew', (at365) => { at365.there = null }, ['a goal, and more', 'both']],
    ['was changed on another device: the visitor chooses', (at365) => { at365.there = { text: 'at home', mark: 'home' } }, ['at home', 'two']],
  ])('a new yes after a stop, when the copy in the account %s', async (_, happen, [there, state]) => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365)
    at365.refuses = true
    write('a goal, and')
    await halfAMinute()
    await work.turnOff()
    expect(work.state()).toBe('left')
    at365.refuses = false
    happen(at365)
    write('a goal, and more')
    await work.turnOn('keepBoth')
    await settled()
    expect([browser.there?.text, at365.there?.text, work.state()]).toEqual(['a goal, and more', there, state])
  })

  it('a new yes does not write over work of the account that this page has never shown', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'from a later version', at365)
    const unread = page(browser, at365)
    await unread.work.open(notThisVersion)
    await unread.work.turnOff()
    unread.write('new work')
    await unread.work.turnOn('keepBoth')
    await settled()
    expect([at365.there?.text, unread.work.state()]).toEqual(['from a later version', 'two'])

    const begun = page(shelf(), at365), { there } = at365
    begun.write('today')
    await begun.work.open(begun.show)
    await begun.work.turnOff('forgetAccount')
    expect([at365.there, begun.work.state()]).toEqual([null, 'off'])
    at365.there = there // another device puts it back
    await begun.work.turnOn('keepBoth')
    await settled()
    expect([at365.there?.text, begun.work.state()]).toEqual(['from a later version', 'two'])
  })

  it('a user who stops is told that the account has work, also when that answered before this browser was read', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'on this device only')
    await keeping(shelf(), 'at home', at365)
    const read = holdUp(browser), { work } = await opened(browser, at365)
    read()
    await settled()
    expect(work.state()).toBe('two')
    await work.turnOff()
    expect([browser.there, at365.there?.text, work.state(), work.button()]).toEqual([null, 'at home', 'left', 'forgetAccount'])
  })

  it('a yes to removing the copy here deletes no last copy, when the account has lost its own between the question and the yes', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365), asked = work.button()
    at365.there = null
    write('a goal, and more')
    await halfAMinute()
    expect([asked, work.button()]).toEqual(['forgetHere', 'forget'])
    await work.turnOff('forgetHere')
    expect([browser.there?.text, work.state()]).toEqual(['a goal, and more', 'kept'])
  })

  it('a copy that was on its way does not turn work of this device into work for the account', async () => {
    const { browser, at365, work, write, answer } = await onItsWay('a goal')
    void work.turnOff()
    await settled()
    void work.turnOn('keep')
    answer()
    write('mine')
    await halfAMinute()
    expect([browser.there?.text, at365.there?.text, work.state(), work.button()]).toEqual(['mine', 'a goal', 'kept', 'forget'])
  })

  it('a user who stops between two attempts at the account has the second one not made', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await opened(browser, at365)
    at365.losesAnswers = true
    write('a goal')
    await work.turnOn()
    await settled()
    at365.losesAnswers = false
    write('a goal, and more')
    await pause()
    const answer = holdUp(at365)
    await halfAMinute()
    void work.turnOff()
    await settled()
    answer()
    await halfAMinute()
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'left'])
  })

  it('a yes to "stop keeping" stops the sending too, when there is no copy here any more or it could not be deleted', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365)
    await work.turnOff('forgetHere')
    expect(work.state()).toBe('account')
    await work.turnOff('forget')
    write('more')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['a goal', 'left'])

    const its = shelf(), there = account(), stuck = await keeping(its, 'a goal', there)
    its.clear = async () => { throw new Error('no answer') }
    await stuck.work.turnOff('forget')
    expect(stuck.work.state()).toBe('failed')
    stuck.write('more')
    await halfAMinute()
    expect([its.there?.text, there.there?.text, stuck.work.state()]).toEqual(['more', 'a goal', 'kept'])
  })

  it('nor is a change that was waiting written after a stop that this browser did not take', async () => {
    const browser = shelf(), { work, write } = await keeping(browser, 'a goal')
    browser.clear = async () => { throw new Error('no answer') }
    write('a goal, and more')
    await work.turnOff('forget')
    await pause()
    expect([browser.there?.text, work.state()]).toEqual(['a goal', 'failed'])
  })

  it('a change that this browser had not written when the user stopped is not sent any more', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await opened(browser, at365)
    const answer = holdUp(at365), written = holdUp(browser)
    write('a goal')
    void work.turnOn()
    await settled()
    write('a goal, and more')
    written()
    await settled()
    void work.turnOff()
    await settled()
    answer()
    await settled()
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'left'])
    await halfAMinute()
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'left'])
  })

  it('a user who says yes again in a browser that is full by now can still stop, when the first sending arrives', async () => {
    const { browser, at365, work, write, answer } = await onItsWay('a goal')
    void work.turnOff()
    await settled()
    browser.room = 0
    void work.turnOn('keepBoth')
    answer()
    await settled()
    expect([browser.there, at365.there?.text]).toEqual([null, 'a goal'])
    expect([work.state(), work.button()], 'there is nothing on this device to remove').toEqual(['failed', 'forget'])
    await work.turnOff()
    expect([at365.there?.text, work.state()]).toEqual(['a goal', 'left'])
  })

  it('a user who writes on while the copy here is being removed keeps it, and it is no work of another device', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365), answer = holdUp(at365)
    void work.turnOff()
    await settled()
    write('a goal, and more')
    await pause()
    answer()
    await settled()
    expect([browser.there?.text, at365.there?.text, work.state(), work.button()]).toEqual(['a goal, and more', 'a goal', 'kept', 'forgetHere'])
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['a goal, and more', 'both'])
  })

  it('what another tab has brought to the account while the copy here was being removed is no work of another device', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365), answer = holdUp(at365)
    void work.turnOff()
    await settled()
    write('a goal, and more')
    await pause()
    at365.busy = Promise.resolve()
    await opened(browser, at365)
    answer()
    await settled()
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal, and more', 'account'])
    write('and on')
    await halfAMinute()
    expect([at365.there?.text, work.state()]).toEqual(['and on', 'account'])
  })

  it('the account gets the last change before the copy on this device goes', async () => {
    const browser = shelf(), at365 = account(), { work, write } = await keeping(browser, 'a goal', at365)
    write('the last words')
    await work.turnOff()
    expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'the last words', 'account'])
  })

  it.each<[string, (at365: ReturnType<typeof account>) => void, KeptState, KeptState]>([
    ['does not answer', (at365) => { at365.refuses = true }, 'kept', 'left'],
    ['has the work of another device', (at365) => { at365.there = { text: 'at home', mark: 'home' } }, 'two', 'left'],
    ['has another text under the same version', (at365) => { at365.there = { text: 'not this', mark: at365.there!.mark } }, 'two', 'left'],
    ['has nothing any more', (at365) => { at365.there = null }, 'kept', 'off'],
  ])('the copy on this device stays when the account %s', async (_, happen, state, after) => {
    const browser = shelf(), at365 = account(), { work } = await keeping(browser, 'a goal', at365)
    happen(at365)
    await work.turnOff()
    expect([browser.there?.text, work.state()]).toEqual(['a goal', state])
    // What is left is this device's own copy. The button says so now, and deletes it whatever becomes of the account.
    expect(work.button()).toBe('forget')
    await work.turnOff()
    expect([browser.there, work.state()]).toEqual([null, after])
  })

  it('work that the account has under the same version with another text can still be put there', async () => {
    const browser = shelf(), at365 = account(), { work } = await keeping(browser, 'a goal', at365)
    at365.there = { text: 'not this', mark: at365.there!.mark }
    await work.turnOff()
    await work.choose('here')
    expect([browser.there?.text, at365.there.text, work.state()]).toEqual(['a goal', 'a goal', 'both'])
  })

  it('says that the work is still in the account when it could not be deleted there', async () => {
    const at365 = account()
    await keeping(shelf(), 'a goal', at365)
    const { work } = await opened(shelf(), at365)
    at365.refuses = true
    await work.turnOff()
    expect([at365.there?.text, work.state(), work.button()]).toEqual(['a goal', 'account', 'forgetAccount'])
  })

  it('work that was deleted at 365 stays on this device, and is not sent again by itself', async () => {
    const browser = shelf(), at365 = account(), open = await keeping(browser, 'a goal', at365), device = await opened(shelf(), at365)
    at365.there = null
    open.write('more')
    device.write('more')
    await halfAMinute()
    expect([at365.there, browser.there?.text, open.work.state(), device.work.state()]).toEqual([null, 'more', 'kept', 'off'])
    const next = await opened(browser, at365)
    next.write('and more')
    await halfAMinute()
    expect([at365.there, browser.there?.text, next.work.state(), next.work.button()]).toEqual([null, 'and more', 'kept', 'forget'])
  })

  it('two tabs with an account: the second says elsewhere, and sends nothing', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'start', at365)
    const one = await opened(browser, at365), two = await opened(browser, at365)
    one.write('from tab one')
    await pause()
    two.write('from tab two')
    await halfAMinute()
    expect([browser.there?.text, at365.there?.text, at365.writes]).toEqual(['from tab one', 'from tab one', 2])
    expect([one.work.state(), two.work.state()]).toEqual(['both', 'elsewhere'])
  })

  it('a user who began before the account\'s work arrived chooses, and keeps nothing on this device by it', async () => {
    const browser = shelf(), at365 = account()
    await keeping(shelf(), 'yesterday', at365)
    const { work, write, show, text } = page(browser, at365)
    write('today')
    await work.open(show)
    await halfAMinute()
    expect([text(), at365.there?.text, work.state()]).toEqual(['today', 'yesterday', 'two'])
    await work.choose('here')
    expect([at365.there?.text, work.state(), browser.there]).toEqual(['today', 'account', null])
  })

  it('sends nothing before the choice, also when there is no copy here and the user writes on', async () => {
    const hide = hideable(), browser = shelf(), at365 = account()
    await keeping(shelf(), 'yesterday', at365)
    const { work, write, show } = page(browser, at365)
    write('today')
    await work.open(show)
    write('today, and more')
    await halfAMinute()
    write('today, and much more')
    await hide()
    await halfAMinute()
    expect([at365.there?.text, browser.there, work.state()]).toEqual(['yesterday', null, 'two'])
  })

  it('leaves alone what the app cannot read in the account, until the user deletes it', async () => {
    const hide = hideable(), at365 = account()
    await keeping(shelf(), 'from a later version', at365)
    const { work, write } = page(shelf(), at365)
    await work.open(notThisVersion)
    write('new work')
    await hide()
    await halfAMinute()
    expect([at365.there?.text, work.state(), work.button()]).toEqual(['from a later version', 'unreadable', 'forgetAccount'])
    await work.turnOff()
    expect([at365.there, work.state()]).toEqual([null, 'off'])
  })

  it('shows the work of this device when another one has sent what this version of the app cannot read', async () => {
    const browser = shelf(), at365 = account()
    await keeping(browser, 'old form', at365)
    at365.there = { text: 'new form', mark: 'later' }
    const { work, show, text } = page(browser, at365)
    await work.open((kept, instead) => (kept === 'new form' ? notThisVersion() : show(kept, instead)))
    await settled()
    expect(work.state()).toBe('two')
    await work.choose('account')
    expect([text(), browser.there?.text, at365.there.text, work.state()]).toEqual(['old form', 'old form', 'new form', 'two'])
  })

  describe('the account says that it has work, and does not give it', () => {
    /** With nothing in this browser, and with the older version of it. */
    const forms: [string, () => Promise<{ at365: ReturnType<typeof account>; browser: ReturnType<typeof shelf> }>, { shown: string; button: KeptButton; after: KeptState }][] = [
      ['nothing', async () => {
        const at365 = account()
        await keeping(shelf(), 'a week of work', at365)
        return { at365, browser: shelf() }
      }, { shown: '', button: 'keep', after: 'account' }],
      ['an older version', async () => {
        const { at365, school } = await wentOnAtHome()
        return { at365, browser: school }
      }, { shown: 'start', button: 'forget', after: 'both' }],
    ]
    async function unseen(begin: (typeof forms)[0][1]) {
      const { at365, browser } = await begin(), hide = hideable(), newer = at365.there?.text
      at365.hidesWork = true
      const tab = await opened(browser, at365), read = vi.spyOn(at365, 'read'), look = vi.spyOn(at365, 'look')
      return { at365, browser, hide, newer, tab, read, look }
    }

    it.each(forms)('says so when this browser has %s, offers this browser only, and shows the work once it comes', async (_, begin, { shown, button, after }) => {
      const { at365, newer, tab, read, look } = await unseen(begin)
      expect([tab.text(), tab.work.state(), tab.states.at(-1), tab.work.button()]).toEqual([shown, 'unseen', 'unseen', button])
      expect(isSafe('unseen')).toBe(false)
      await halfAMinute()
      expect([tab.text(), tab.work.state(), read.mock.calls.length], 'asked once more').toEqual([shown, 'unseen', 1])
      at365.hidesWork = false
      await halfAMinute()
      expect([tab.text(), tab.work.state(), look.mock.calls.length]).toEqual([newer, after, 2])
      await halfAMinute()
      expect(look.mock.calls.length, 'and no more once it is there').toBe(2)
    })

    it.each(forms)('asks at once when the page is shown again, and never twice within half a minute (this browser has %s)', async (_, begin, { shown, after }) => {
      const { at365, hide, newer, tab, look } = await unseen(begin)
      await vi.advanceTimersByTimeAsync(20_000)
      await hide()
      await hide(false)
      await vi.advanceTimersByTimeAsync(9_999)
      expect([tab.text(), look.mock.calls.length]).toEqual([shown, 0])
      await vi.advanceTimersByTimeAsync(1)
      expect(look.mock.calls.length).toBe(1)
      await hide()
      at365.hidesWork = false
      vi.setSystemTime(Date.now() + 600_000) // a phone stops the clocks of a page that it does not show
      await hide(false)
      expect([tab.text(), tab.work.state(), look.mock.calls.length]).toEqual([newer, after, 2])
    })

    it.each(forms)('lets the user choose when they have begun meanwhile, and not before the work can be read (this browser has %s)', async (_, begin, { after }) => {
      const { at365, newer, tab } = await unseen(begin)
      tab.write('begun')
      await halfAMinute()
      expect([tab.text(), at365.there?.text, tab.work.state()]).toEqual(['begun', newer, 'unseen'])
      at365.hidesWork = false
      await halfAMinute()
      expect([tab.text(), at365.there?.text, tab.work.state()]).toEqual(['begun', newer, 'two'])
      await tab.work.choose('account')
      expect([tab.text(), at365.there?.text, tab.work.state()]).toEqual([newer, newer, after])
    })

    it.each(forms)('sends nothing meanwhile, whatever the user says yes to (this browser has %s)', async (_, begin) => {
      const { at365, browser, hide, newer, tab } = await unseen(begin), { writes } = at365
      tab.write('begun')
      await tab.work.turnOn('keepBoth') // the question may have been asked before the account answered
      tab.write('begun, and more')
      await hide()
      await halfAMinute()
      expect([browser.there?.text, at365.there?.text, at365.writes]).toEqual(['begun, and more', newer, writes])
      expect([tab.work.state(), tab.work.button()]).toEqual(['unseen', 'forget'])
      at365.hidesWork = false
      await halfAMinute()
      expect([browser.there?.text, at365.there?.text, tab.work.state()]).toEqual(['begun, and more', newer, 'two'])
    })

    it.each(forms)('goes on asking when the account says nothing at all for a while (this browser has %s)', async (_, begin, { after }) => {
      const { at365, newer, tab } = await unseen(begin)
      at365.refuses = true
      await halfAMinute()
      expect(tab.work.state()).toBe('unseen')
      Object.assign(at365, { refuses: false, hidesWork: false })
      await halfAMinute()
      expect([tab.text(), tab.work.state()]).toEqual([newer, after])
    })

    it.each(forms)('ends when the work is deleted there (this browser has %s)', async (_, begin, { shown }) => {
      const { at365, browser, tab } = await unseen(begin)
      at365.there = null
      await halfAMinute()
      expect([tab.text(), browser.there?.text ?? '', tab.work.state()]).toEqual([shown, shown, shown ? 'kept' : 'off'])
    })

    it('a user who stops is told that the account has work, and it is not asked for any more', async () => {
      const { at365, browser, tab, look } = await unseen(forms[1][1])
      await tab.work.turnOff()
      at365.hidesWork = false
      await halfAMinute()
      expect([tab.text(), browser.there, tab.work.state(), look.mock.calls.length]).toEqual(['start', null, 'left', 0])
    })

    it('nor is it once another tab goes on with the work of this browser', async () => {
      const { browser, tab, look } = await unseen(forms[1][1]), other = await opened(browser)
      other.write('from another tab')
      await pause()
      tab.write('from this one')
      await halfAMinute()
      expect([tab.work.state(), look.mock.calls.length]).toEqual(['elsewhere', 0])
    })

    it('does not go on saying so once the app may keep no work there', async () => {
      const { at365, tab, look } = await unseen(forms[0][1])
      at365.isOff = true
      await halfAMinute()
      await halfAMinute()
      expect([tab.work.state(), tab.work.button(), look.mock.calls.length]).toEqual(['off', 'keep', 1])
    })
  })

  describe('a stop whose sending was never answered', () => {
    it('before the stop: the page looks once, and says that the account has the work', async () => {
      const browser = shelf(), at365 = account(), { work, write } = await opened(browser, at365)
      at365.losesAnswers = true
      write('a goal')
      await work.turnOn()
      await settled()
      const look = vi.spyOn(at365, 'look')
      await work.turnOff()
      await settled()
      expect([browser.there, at365.there?.text, work.state(), work.button()]).toEqual([null, 'a goal', 'left', 'forgetAccount'])
      await halfAMinute()
      expect(look.mock.calls.length).toBe(1)
    })

    it.each<[string, Partial<ReturnType<typeof account>>, KeptState]>([
      ['the account has it', { losesAnswers: true }, 'left'],
      ['the account does not have it', { refuses: true }, 'off'],
    ])('while it is on its way: %s', async (_, trouble, state) => {
      const { browser, at365, work, answer } = await onItsWay('a goal'), { look } = at365
      at365.look = () => { at365.refuses = false; return look() } // it answers again by then
      Object.assign(at365, trouble)
      void work.turnOff()
      await settled()
      expect(work.state()).toBe('off')
      answer()
      await settled()
      expect([browser.there, work.state()]).toEqual([null, state])
    })
  })

  describe('"Delete from my 365 account" on a page that is behind', () => {
    /** At school the page shows the work that the account had, without a copy. At home the user has gone on since. */
    async function behind() {
      const at365 = account()
      await keeping(shelf(), 'start', at365)
      const school = await opened(shelf(), at365), home = await opened(shelf(), at365)
      home.write('start, and an hour at home')
      await halfAMinute()
      return { at365, school }
    }

    it('deletes nothing that the page has never shown, and shows it', async () => {
      const { at365, school } = await behind()
      expect([school.text(), school.work.state()]).toEqual(['start', 'account'])
      await school.work.turnOff('forgetAccount')
      expect([at365.there?.text, school.text(), school.work.state()]).toEqual(['start, and an hour at home', 'start, and an hour at home', 'account'])
      await school.work.turnOff('forgetAccount')
      expect([at365.there, school.work.state()], 'now the user has seen what goes').toEqual([null, 'off'])
    })

    it('lets the user choose when they have changed something here', async () => {
      const { at365, school } = await behind()
      school.write('start, and a minute at school')
      await school.work.turnOff('forgetAccount')
      await halfAMinute()
      expect([at365.there?.text, school.text(), school.work.state()]).toEqual(['start, and an hour at home', 'start, and a minute at school', 'two'])
    })

    it.each([['here', 'mine'], ['account', 'at home']] as const)('lets the user choose after a stop too, because the page may have the last copy of its own work (%s)', async (choice, chosen) => {
      const browser = shelf(), at365 = account()
      await keeping(browser, 'mine')
      await keeping(shelf(), 'at home', at365)
      const answer = holdUp(at365), { work, text } = await opened(browser, at365)
      await work.turnOff()
      answer()
      await settled()
      expect([browser.there, work.state()]).toEqual([null, 'left'])
      await work.turnOff('forgetAccount')
      await halfAMinute()
      expect([at365.there?.text, text(), work.state()]).toEqual(['at home', 'mine', 'two'])
      await work.choose(choice)
      expect([at365.there?.text, text(), browser.there, work.state()]).toEqual([chosen, chosen, null, 'account'])
    })

    it('names what it deletes, so that what comes between the look and the deletion stays', async () => {
      const at365 = account()
      await keeping(shelf(), 'start', at365)
      const { work, text } = await opened(shelf(), at365), { clear } = at365, seen = at365.there?.mark
      const named = vi.fn<Account['clear']>((over) => {
        at365.there = { text: 'at home', mark: 'home' }
        return clear(over)
      })
      at365.clear = named
      await work.turnOff('forgetAccount')
      expect(named.mock.calls).toEqual([[seen]])
      expect([at365.there?.text, text(), work.state()]).toEqual(['at home', 'at home', 'account'])
    })

    it('says that there is work when that cannot be read, and shows it once it comes', async () => {
      const { at365, school } = await behind()
      at365.hidesWork = true
      await school.work.turnOff('forgetAccount')
      expect([at365.there?.text, school.text(), school.work.state(), school.work.button()]).toEqual(['start, and an hour at home', 'start', 'unseen', 'keep'])
      at365.hidesWork = false
      await halfAMinute()
      expect([school.text(), school.work.state()]).toEqual(['start, and an hour at home', 'account'])
    })

    it('deletes nothing when the account does not say what is there', async () => {
      const { at365, school } = await behind(), clear = vi.spyOn(at365, 'clear')
      at365.look = async () => { throw new Error('no answer') }
      await school.work.turnOff('forgetAccount')
      expect([clear.mock.calls.length, school.text(), school.work.state(), school.work.button()]).toEqual([0, 'start', 'account', 'forgetAccount'])
    })

    it('shows newer work that the app can read on a page that could not read the older', async () => {
      const at365 = account()
      await keeping(shelf(), 'new form', at365)
      const { work, show, text } = page(shelf(), at365)
      await work.open((kept, instead) => (kept === 'new form' ? notThisVersion() : show(kept, instead)))
      expect(work.state()).toBe('unreadable')
      at365.there = { text: 'old form', mark: 'later' }
      await work.turnOff('forgetAccount')
      expect([at365.there?.text, text(), work.state()]).toEqual(['old form', 'old form', 'account'])
    })

    it('deletes this page\'s own work, also when it never heard that this had arrived', async () => {
      const at365 = account()
      await keeping(shelf(), 'start', at365)
      const { work, write } = await opened(shelf(), at365)
      at365.losesAnswers = true
      write('start, and more')
      await halfAMinute()
      expect([at365.there?.text, work.state()]).toEqual(['start, and more', 'failed'])
      await work.turnOff('forgetAccount')
      expect([at365.there, work.state()]).toEqual([null, 'off'])
    })

    it('still deletes when the app may keep no more there, and then offers this browser only', async () => {
      const at365 = account(), browser = shelf(), { work } = await keeping(browser, 'a goal', at365)
      await work.turnOff('forget')
      at365.isOff = true
      await work.turnOff('forgetAccount')
      expect([at365.there, work.state(), work.button()]).toEqual([null, 'off', 'keep'])
    })

    it('says that the last change is kept nowhere as soon as the app may keep no more there, and not only after the deletion', async () => {
      const at365 = account(), { clear } = at365
      await keeping(shelf(), 'at school', at365)
      const { work, states, write } = await opened(shelf(), at365)
      write('at home')
      at365.isOff = true
      let said: KeptState | undefined
      at365.clear = async (over) => {
        said = states.at(-1)
        return clear(over)
      }
      await work.turnOff('forgetAccount')
      expect([said, at365.there, work.state()]).toEqual(['failed', null, 'off'])
    })

    it('pressed twice, it does nothing about what another device sends after the first', async () => {
      const at365 = account(), { clear } = at365
      await keeping(shelf(), 'start', at365)
      const { work, text } = await opened(shelf(), at365)
      at365.clear = async (over) => {
        const answer = await clear(over)
        at365.there = { text: 'at home', mark: 'home' }
        return answer
      }
      await Promise.all([work.turnOff('forgetAccount'), work.turnOff('forgetAccount')])
      expect([at365.there?.text, text(), work.state()]).toEqual(['at home', 'start', 'off'])
    })

    it('pressed twice before the first is answered, it leaves alone what the first has found', async () => {
      const { at365, school } = await behind()
      await Promise.all([school.work.press('forgetAccount'), school.work.press('forgetAccount')])
      expect([at365.there?.text, school.text(), school.work.state()]).toEqual(['start, and an hour at home', 'start, and an hour at home', 'account'])
    })

    it('nor does the second delete it after a stop, where the user has yet to choose', async () => {
      const at365 = account(), { work, text } = await keeping(shelf(), 'start', at365)
      await work.press('forget')
      at365.there = { text: 'at home', mark: 'home' }
      await Promise.all([work.press('forgetAccount'), work.press('forgetAccount')])
      expect([at365.there?.text, text(), work.state()]).toEqual(['at home', 'start', 'two'])
    })

    it('leaves alone what the page finds by itself after the press, when the user comes back to it', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'start', at365)
      const { work, text } = await opened(shelf(), at365)
      at365.refuses = true
      await work.press('forgetAccount')
      Object.assign(at365, { refuses: false, there: { text: 'at home', mark: 'home' } })
      await halfAMinute()
      const answer = holdUp(at365)
      await hide(false)
      const pressed = work.press('forgetAccount')
      answer()
      await pressed
      expect([at365.there?.text, text(), work.state()]).toEqual(['at home', 'at home', 'account'])
    })
  })

  describe('the buttons of a user who has stopped', () => {
    async function stopped() {
      const browser = shelf(), at365 = account(), tab = await keeping(browser, 'a goal', at365)
      await tab.work.press('forget')
      expect([browser.there, tab.work.state()]).toEqual([null, 'left'])
      return { browser, at365, ...tab }
    }

    it('are a new yes, and the deletion in the account', async () => {
      const { browser, at365, work, write } = await stopped()
      expect(work.buttons()).toEqual(['keepBoth', 'forgetAccount'])
      write('a goal, and more')
      await work.press('keepBoth')
      await settled()
      expect([browser.there?.text, at365.there?.text, work.state(), work.buttons()]).toEqual(['a goal, and more', 'a goal, and more', 'both', ['forgetHere']])
      await work.press('forgetHere')
      expect([browser.there, work.state(), work.buttons()]).toEqual([null, 'account', ['forgetAccount']])
      await work.press('forgetAccount')
      expect([at365.there, work.state(), work.buttons()]).toEqual([null, 'off', ['keepBoth']])
    })

    it('offer this browser only while the account does not answer', async () => {
      const { at365, work, states } = await stopped(), told = states.length
      at365.refuses = true
      await work.press('forgetAccount')
      expect([at365.there?.text, work.state(), work.buttons()]).toEqual(['a goal', 'left', ['keep', 'forgetAccount']])
      expect(states.slice(told), 'the page shows the other button').toEqual(['left'])
    })

    it('a yes to the deletion is none to keeping, whichever function gets it', async () => {
      const { browser, at365, work } = await stopped()
      await work.turnOn('forgetAccount' as never)
      await halfAMinute()
      expect([browser.there, at365.there?.text, work.state()]).toEqual([null, 'a goal', 'left'])
    })

    it('a yes to the deletion that comes after a new yes does nothing, and the last change is still written', async () => {
      const { browser, at365, work, write } = await stopped()
      await work.press('keep')
      write('a goal, and more')
      await work.press('forgetAccount')
      await pause()
      expect([browser.there?.text, at365.there?.text, work.state()]).toEqual(['a goal, and more', 'a goal', 'kept'])
    })
  })

  describe('the account does not answer, and the page is shown again', () => {
    it('work that is nowhere else is sent then, and no sooner than half a minute after the last try', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      const { work, write } = await opened(shelf(), at365)
      at365.refuses = true
      write('at home')
      await hide()
      expect(work.state()).toBe('failed')
      at365.refuses = false
      const look = vi.spyOn(at365, 'look')
      await hide(false)
      await vi.advanceTimersByTimeAsync(29_999)
      expect([look.mock.calls.length, work.state()]).toEqual([0, 'failed'])
      await vi.advanceTimersByTimeAsync(1)
      expect([at365.there?.text, work.state()]).toEqual(['at home', 'account'])
      await hide()
      await hide(false)
      await halfAMinute()
      expect(look.mock.calls.length, 'once, because it has answered').toBe(1)
    })

    it('the half a minute begins anew with each try, and ends when one is answered', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      const { work, write } = await opened(shelf(), at365), look = vi.spyOn(at365, 'look')
      at365.refuses = true
      write('at home')
      await hide()
      await vi.advanceTimersByTimeAsync(20_000)
      await hide(false)
      await vi.advanceTimersByTimeAsync(5_000)
      await hide() // sends, and is refused again
      await vi.advanceTimersByTimeAsync(20_000)
      expect([look.mock.calls.length, work.state()]).toEqual([0, 'failed'])
      at365.refuses = false
      await hide() // sends
      await halfAMinute()
      expect([at365.there?.text, work.state(), look.mock.calls.length]).toEqual(['at home', 'account', 0])
    })

    it('a page that has nothing to send sends nothing, and its next change still goes there', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      const { work, write } = await opened(shelf(), at365)
      write('at home')
      await halfAMinute()
      at365.refuses = true
      await work.turnOff('forgetAccount') // the last answer was none
      at365.refuses = false
      const { writes } = at365
      await halfAMinute()
      await hide(false)
      await halfAMinute()
      expect([at365.writes - writes, work.state()]).toEqual([0, 'account'])
      write('at home, and more')
      await halfAMinute()
      expect([at365.there?.text, work.state()]).toEqual(['at home, and more', 'account'])
    })

    it('work without a copy here is not said to be on its way once the app may keep no more there', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      const { work, write } = await opened(shelf(), at365)
      at365.refuses = true
      await work.turnOff('forgetAccount')
      Object.assign(at365, { refuses: false, isOff: true })
      await halfAMinute()
      await hide(false)
      expect(work.state(), 'as it was').toBe('account')
      write('at home')
      expect(work.state()).toBe('failed')
      await halfAMinute()
      expect([at365.there?.text, work.state()]).toEqual(['at school', 'failed'])
    })

    it('the user chooses when another device has gone on since', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      const { work, write, text } = await opened(shelf(), at365)
      at365.refuses = true
      write('at home')
      await halfAMinute()
      expect(work.state()).toBe('failed')
      Object.assign(at365, { refuses: false, there: { text: 'at school, later', mark: 'later' } })
      await halfAMinute()
      await hide(false)
      expect([at365.there?.text, text(), work.state()]).toEqual(['at school, later', 'at home', 'two'])
    })

    it('an opening that got no answer is made up for', async () => {
      const hide = hideable(), at365 = account()
      await keeping(shelf(), 'at school', at365)
      at365.refuses = true
      const { work, text } = await opened(shelf(), at365)
      expect([text(), work.state()]).toEqual(['', 'off'])
      at365.refuses = false
      await hide()
      await halfAMinute()
      await hide(false)
      expect([text(), work.state()]).toEqual(['at school', 'account'])
    })
  })

  it('names every writing as the portal wants a version: 1 to 64 letters, digits, dots, lines and hyphens, and not "none"', async () => {
    for (const number of [0, 5e-324, 1e-7, 1 / 3, 1 - 2 ** -53]) {
      vi.spyOn(Math, 'random').mockReturnValueOnce(number)
      const browser = shelf()
      await keeping(browser, 'a goal')
      expect(browser.there?.mark).toMatch(/^(?!none$)[A-Za-z0-9._-]{1,64}$/)
    }
  })
})
