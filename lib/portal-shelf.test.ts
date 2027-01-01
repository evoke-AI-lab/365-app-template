import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSlug } from '@/lib/config'
import { keepWork, type Kept, type Shelf } from '@/lib/kept-work'
import { portalShelf } from '@/lib/portal-shelf'

const PLACE = 'P8-XTrUQxJoLAJWhciCFu7'
const LIST = `/api/store/v1/${getSlug()}`
const WORK = `${LIST}/work`

/** The portal. Each test says what it answers, one after the other. */
const fetchMock = vi.fn<(address: string, options: RequestInit) => Promise<Response>>()
const asked = () => fetchMock.mock.calls.map(([address, { method = 'GET' }]) => `${method} ${address}`)
const sentWith = (call = 0) => new Headers(fetchMock.mock.calls[call][1].headers)

const listed = (items: object[], itemBytes = 5_000_000) =>
  Response.json({ keeps: true, usedBytes: 0, allowedBytes: 20_000_000, itemBytes, maxItems: 200, items })
const item = (key: string) => ({ key, bytes: 6, contentType: 'text/plain', version: 'a', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z' })
const bytes = (text: string, version: string) => new Response(new TextEncoder().encode(text), { headers: { 'x-365-version': version } })
const stored = () => Response.json({ version: 'b', bytes: 6, usedBytes: 6 })
const refused = (status: number, code: string, more: object = {}, headers: HeadersInit = {}) =>
  Response.json({ error: { code, message: 'For the author.', ...more } }, { status, headers })

function answers(...all: Response[]) {
  for (const answer of all) fetchMock.mockResolvedValueOnce(answer)
}

/** The shelf of a page under the portal. */
function opened() {
  const shelf = portalShelf(PLACE)
  if (!shelf) throw new Error('This copy has no portal')
  return shelf
}

beforeEach(() => {
  fetchMock.mockReset().mockRejectedValue(new Error('asked once more than the test expects'))
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('NEXT_PUBLIC_BASE_PATH', `/${getSlug()}`)
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('portalShelf', () => {
  it('asks the list alone for what is there, and for the work itself only when that is to be read', async () => {
    answers(Response.json({ keeps: false }), listed([]), listed([item('another')]), listed([item('work')]), bytes('a goal', 'b'))
    const shelf = opened()
    expect(await shelf.look()).toBe('off')
    expect(await shelf.look()).toEqual({ mark: null })
    expect(await shelf.look()).toEqual({ mark: null })
    expect(await shelf.look()).toEqual({ mark: 'a' })
    expect(await shelf.read(), 'with the version that came with the text').toEqual({ text: 'a goal', mark: 'b' })
    expect(asked()).toEqual([`GET ${LIST}`, `GET ${LIST}`, `GET ${LIST}`, `GET ${LIST}`, `GET ${WORK}`])
    for (const call of [0, 4]) expect(sentWith(call).get('x-365-place')).toBe(PLACE)
  })

  it('finds nothing to read when the work was deleted since the list was made', async () => {
    answers(refused(404, 'not_found'))
    expect(await opened().read()).toBeNull()
  })

  it('sends the place, its version and the one that it replaces, and says what is there instead', async () => {
    answers(stored(), stored(), refused(409, 'changed', { version: 'c' }), refused(409, 'changed', { version: null }))
    const shelf = opened()
    expect(await shelf.replace(null, { text: '目標', mark: 'a' })).toBe(true)
    expect(await shelf.replace('a', { text: 'a goal', mark: 'b' })).toBe(true)
    expect(await shelf.replace('a', { text: 'a goal', mark: 'd' })).toEqual({ mark: 'c' })
    expect(await shelf.replace('a', { text: 'a goal', mark: 'd' }), 'deleted').toEqual({ mark: null })
    expect(asked()).toEqual([`PUT ${WORK}`, `PUT ${WORK}`, `PUT ${WORK}`, `PUT ${WORK}`])
    const names = [0, 1, 2].map((call) => ['x-365-place', 'x-365-version', 'x-365-over'].map((name) => sentWith(call).get(name)))
    expect(names).toEqual([[PLACE, 'a', 'none'], [PLACE, 'b', 'a'], [PLACE, 'd', 'a']])
    expect(await new Response(fetchMock.mock.calls[0][1].body).text()).toBe('目標')
  })

  it('a refusal is no "something else is there"', async () => {
    const shelf = opened()
    for (const [status, code] of [[409, 'allowance_full'], [409, 'too_many_items'], [403, 'app_keeps_nothing'], [503, 'store_full'], [503, 'store_unavailable'], [409, 'changed']] as const) {
      answers(refused(status, code))
      await expect(shelf.replace('a', { text: 'a goal', mark: 'b' }), code).rejects.toThrow()
    }
    answers(new Response('<html>', { status: 502 }), refused(503, 'store_unavailable'))
    await expect(shelf.look()).rejects.toThrow()
    await expect(shelf.read()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(8)
  })

  it('does not send what is larger than the portal takes', async () => {
    answers(listed([], 6), stored())
    const shelf = opened()
    await shelf.look()
    await expect(shelf.replace(null, { text: '目標!', mark: 'a' }), '7 bytes in 3 letters').rejects.toThrow()
    expect(asked()).toEqual([`GET ${LIST}`])
    expect(await shelf.replace(null, { text: '目標', mark: 'a' })).toBe(true)
  })

  it('learns from a refusal what is too large when the list did not say it, and sends less again', async () => {
    answers(refused(413, 'item_too_large'), stored())
    const shelf = opened()
    for (const text of ['a goal', 'a goal', 'a goal and more']) await expect(shelf.replace(null, { text, mark: 'a' })).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await shelf.replace(null, { text: 'a', mark: 'a' })).toBe(true)
  })

  it('lets a small writing go on after the page is closed, and not a large one, which a browser refuses then', async () => {
    answers(stored(), stored())
    const shelf = opened()
    await shelf.replace(null, { text: 'a'.repeat(59_999), mark: 'a' })
    await shelf.replace('a', { text: 'a'.repeat(60_000), mark: 'b' })
    expect(fetchMock.mock.calls.map(([, { keepalive }]) => keepalive)).toEqual([true, false])
  })

  it('gives back every letter that it got, also the mark with which a table for Excel begins', async () => {
    answers(stored())
    const shelf = opened(), text = '\uFEFF目標,完成\r\n'
    await shelf.replace(null, { text, mark: 'a' })
    answers(new Response(fetchMock.mock.calls[0][1].body, { headers: { 'x-365-version': 'a' } }))
    expect(await shelf.read()).toEqual({ text, mark: 'a' })
  })

  it('deletes the one item, and never asks for everything to be deleted', async () => {
    answers(new Response(null, { status: 204 }))
    await opened().clear()
    expect(asked()).toEqual([`DELETE ${WORK}`])
    expect(sentWith().get('x-365-place')).toBe(PLACE)
    expect(sentWith().has('x-365-over'), 'the portal refuses a deletion that names no version in it').toBe(false)
  })

  it('names the version that it deletes, and says what is there instead', async () => {
    answers(new Response(null, { status: 204 }), refused(409, 'changed', { version: 'c' }), refused(409, 'changed'))
    const shelf = opened()
    expect(await shelf.clear('a')).toBe(true)
    expect(await shelf.clear('a')).toEqual({ mark: 'c' })
    await expect(shelf.clear('a'), 'without saying what').rejects.toThrow()
    expect([0, 1, 2].map((call) => sentWith(call).get('x-365-over'))).toEqual(['a', 'a', 'a'])
  })

  it('no call ever leaves with an empty "x-365-over", or with one that is no version', async () => {
    const shelf = opened()
    for (const over of ['', 'none', 'a goal', 'a'.repeat(65)]) {
      await expect(shelf.clear(over), over).rejects.toThrow()
      await expect(shelf.replace(over, { text: 'a goal', mark: 'b' }), over).rejects.toThrow()
    }
    expect(asked(), 'without a condition the portal would delete whatever is there').toEqual([])
  })

  it('deletes once more when the portal says that the very version to delete is there, and not again and again', async () => {
    const same = () => refused(409, 'changed', { version: 'a' })
    answers(same(), new Response(null, { status: 204 }), same(), same(), same(), refused(409, 'changed', { version: 'c' }))
    const shelf = opened()
    expect(await shelf.clear('a'), 'a writing of it had just arrived').toBe(true)
    expect(await shelf.clear('a'), 'the same answer twice').toEqual({ mark: 'a' })
    expect(await shelf.clear('a'), 'another device was quicker').toEqual({ mark: 'c' })
    expect(fetchMock.mock.calls.map((_, call) => sentWith(call).get('x-365-over'))).toEqual(Array(6).fill('a'))
  })

  it('asks again after a 401, because the sign-in may be renewed in another tab, and no sooner than half a minute after it', async () => {
    answers(refused(401, 'unauthenticated'), listed([item('work')]), refused(401, 'unauthenticated'), stored())
    const shelf = opened(), write = () => shelf.replace('a', { text: 'a goal', mark: 'b' })
    await expect(write()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(29_999)
    for (const call of [write, shelf.look, shelf.read, shelf.clear]) await expect(call()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await shelf.look()).toEqual({ mark: 'a' })
    await expect(write()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(await write()).toBe(true)
  })

  it('asks no more once somebody else has signed in, until the page is loaded anew', async () => {
    answers(refused(409, 'other_account'))
    const shelf = opened()
    await expect(shelf.replace('a', { text: 'a goal', mark: 'b' })).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(86_400_000)
    await expect(shelf.replace('a', { text: 'a goal', mark: 'b' })).rejects.toThrow()
    await expect(shelf.look()).rejects.toThrow()
    await expect(shelf.read()).rejects.toThrow()
    await expect(shelf.clear()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    answers(listed([]))
    expect(await opened().look(), 'a new page').toEqual({ mark: null })
  })

  it('asks no sooner again than the portal says', async () => {
    answers(refused(429, 'rate_limited', {}, { 'retry-after': '60' }), stored())
    const shelf = opened(), write = () => shelf.replace('a', { text: 'a goal', mark: 'b' })
    await expect(write()).rejects.toThrow()
    await vi.advanceTimersByTimeAsync(59_999)
    await expect(write()).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await write()).toBe(true)
  })

  it('still reads and deletes while the portal takes no writings, and a refusal of these does not shorten that', async () => {
    answers(
      refused(429, 'rate_limited', {}, { 'retry-after': '86400' }), listed([item('work')]), bytes('a goal', 'a'), refused(503, 'store_unavailable'), new Response(null, { status: 204 }),
    )
    const shelf = opened(), write = () => shelf.replace('a', { text: 'a goal', mark: 'b' })
    await expect(write()).rejects.toThrow()
    expect(await shelf.look()).toEqual({ mark: 'a' })
    expect(await shelf.read()).toEqual({ text: 'a goal', mark: 'a' })
    await expect(shelf.clear()).rejects.toThrow()
    await expect(write()).rejects.toThrow()
    await shelf.clear()
    expect(asked()).toEqual([`PUT ${WORK}`, `GET ${LIST}`, `GET ${WORK}`, `DELETE ${WORK}`, `DELETE ${WORK}`])
  })

  it('says nothing of the user in an error: no work, no place and no version', async () => {
    answers(refused(409, 'allowance_full'), refused(401, 'unauthenticated'))
    const shelf = opened(), errors: unknown[] = []
    for (let n = 0; n < 3; n++) await shelf.replace('its-over', { text: 'its text', mark: 'its-mark' }).catch((e: unknown) => errors.push(e))
    expect(errors).toHaveLength(3)
    expect(errors.map(String).join()).not.toMatch(new RegExp(`its|${PLACE}`))
  })

  it('is nothing in a copy on its own, which never asks', () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '')
    expect(portalShelf(PLACE)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('the calls that a page makes', () => {
  /** What the portal keeps of this user, and answers from that. */
  function portal(there: { text: string; version: string } | null) {
    const it = { there, isSignedOut: false }
    fetchMock.mockImplementation(async (address, { method, headers, body }) => {
      const its = new Headers(headers), version = it.there?.version ?? null
      if (it.isSignedOut) return refused(401, 'unauthenticated')
      if (address === LIST) return listed(version === null ? [] : [{ ...item('work'), version }])
      if (method === undefined) return it.there ? bytes(it.there.text, it.there.version) : refused(404, 'not_found')
      if (its.get('x-365-over') !== (version ?? 'none')) return refused(409, 'changed', { version })
      if (method === 'DELETE') {
        it.there = null
        return new Response(null, { status: 204 })
      }
      it.there = { text: await new Response(body).text(), version: its.get('x-365-version') ?? '' }
      return stored()
    })
    return it
  }

  /** A page that is open, in a browser with this work. No other tab is there. */
  async function page(here: Kept | null) {
    let text = ''
    const browser: Shelf = {
      read: async () => here,
      replace: async (_, kept) => { here = kept; return true },
      clear: async () => { here = null },
      noteSent: async (_, sent) => { here = here && { ...here, sent } },
    }
    const work = keepWork(browser, () => text, () => {}, opened())
    await work.open((kept) => { text = kept; return true })
    await vi.advanceTimersByTimeAsync(0)
    return { work, text: () => text, write(now: string) { text = now; work.change() } }
  }
  const both = { text: 'a goal', mark: 'a', sent: 'a' }

  it('asks once at the opening when both places have the same', async () => {
    portal({ text: 'a goal', version: 'a' })
    const { work, text } = await page(both)
    expect([text(), work.state(), asked()]).toEqual(['a goal', 'both', [`GET ${LIST}`]])
  })

  it.each([['nothing', null, 'account'], ['what was sent last', both, 'both']] as const)(
    'gets the work of another device, when this browser has %s', async (_, here, state) => {
      portal({ text: 'at home', version: 'home' })
      const { work, text } = await page(here)
      expect([text(), work.state(), asked()]).toEqual(['at home', state, [`GET ${LIST}`, `GET ${WORK}`]])
    },
  )

  it('knows from the refusal of a writing what is there, and does not ask again', async () => {
    const at365 = portal({ text: 'a goal', version: 'a' }), { work, write } = await page(both)
    at365.there = { text: 'at home', version: 'home' }
    write('a goal, and more')
    await vi.advanceTimersByTimeAsync(31_000)
    expect([work.state(), asked()]).toEqual(['two', [`GET ${LIST}`, `PUT ${WORK}`]])
  })

  it('reads the work back before the copy on this device goes, and no more than that', async () => {
    portal({ text: 'a goal', version: 'a' })
    const { work } = await page(both)
    fetchMock.mockClear()
    await work.turnOff('forgetHere')
    expect([work.state(), asked()]).toEqual(['account', [`GET ${WORK}`]])
  })

  it('looks before it deletes, and deletes what it has seen', async () => {
    portal({ text: 'a goal', version: 'a' })
    const { work } = await page(null)
    fetchMock.mockClear()
    await work.press('forgetAccount')
    expect([work.state(), asked(), sentWith(1).get('x-365-over')]).toEqual(['off', [`GET ${LIST}`, `DELETE ${WORK}`], 'a'])
  })

  it('work that is nowhere else is sent when the sign-in has been renewed in another tab and the user comes back', async () => {
    const screen = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('document', screen)
    async function show(hidden: boolean) {
      screen.hidden = hidden
      screen.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(0)
    }
    const at365 = portal({ text: 'at school', version: 'a' }), { work, write } = await page(null)
    at365.isSignedOut = true
    write('at home')
    await show(true)
    expect(work.state()).toBe('failed')
    at365.isSignedOut = false
    await vi.advanceTimersByTimeAsync(40_000)
    await show(false)
    expect([at365.there?.text, work.state()]).toEqual(['at home', 'account'])
  })

  it('a change after the sign-in has ended is sent too, half a minute later', async () => {
    const at365 = portal({ text: 'at school', version: 'a' }), { work, write } = await page(null)
    at365.isSignedOut = true
    write('at home')
    await vi.advanceTimersByTimeAsync(31_000)
    expect(work.state()).toBe('failed')
    at365.isSignedOut = false
    write('at home, and more')
    await vi.advanceTimersByTimeAsync(31_000)
    expect([at365.there?.text, work.state()]).toEqual(['at home, and more', 'account'])
  })
})
