import { getSlug } from '@/lib/config'
import { ACCOUNT_PAUSE_MS, type Account, type Version } from '@/lib/kept-work'

// The user's 365 account as a place for their work (lib/kept-work.ts): one item, which the portal keeps for this app and this user.
// The portal knows the user by its own cookie, which the browser sends along, and it decides whether the app may keep anything.
// Only this file calls it. Nothing here goes into a log, and an error says no more than the portal's own code for what went wrong.

/** The name of the one item. The portal would take more of them, and this shelf has one piece of work. */
const ITEM = 'work'

/** In bytes. A browser lets a smaller writing go on after the page is closed, and refuses to begin a larger one that is to do so. */
const KEEPALIVE_BELOW = 60_000

/** For one call. The portal's largest item, 5 MB, takes 20 seconds on a school's line of 2 Mbit/s. */
const CALL_LIMIT_MS = 60_000

/** With the mark at the beginning, if there is one: what comes back has to be what was sent. */
const UTF_8 = new TextDecoder('utf-8', { ignoreBOM: true })

/** What the portal takes as a version. `none` is its word for "nothing is there". */
const VERSION = /^(?!none$)[A-Za-z0-9._-]{1,64}$/

type List = { keeps: false } | { keeps: true; itemBytes: number; items: { key: string; version: string }[] }

class Refused extends Error {
  /** `version`: of what is there, which the portal says with `changed`. null: nothing. It is not in the message. */
  constructor(readonly code: string, readonly version?: string | null) {
    super(`The 365 account refused: ${code}`)
  }
}
/**
 * The version that a call goes over, for `x-365-over`. Without a version in it nothing is sent: an empty header may be dropped on the
 * way, and a deletion without it takes whatever is there.
 */
function named(over: string): string {
  if (!VERSION.test(over)) throw new Refused('no version')
  return over
}
const isRefusedAs = (code: string, e: unknown): e is Refused => e instanceof Refused && e.code === code
/** What is there instead of the version that a call named, by the portal's refusal. Every other failure stays one. */
function thereInstead(e: unknown): Version {
  if (isRefusedAs('changed', e) && e.version !== undefined) return { mark: e.version }
  throw e
}

/** null for a copy on its own, which has no portal. `place`: this user's place in this app (lib/place.ts). */
export function portalShelf(place: string): Account | null {
  if (!process.env.NEXT_PUBLIC_BASE_PATH) return null
  const list = `/api/store/v1/${getSlug()}`, work = `${list}/${ITEM}`
  /** Somebody else has signed in since. This page asks no more: only loading it again can help. */
  let isOver = false
  /**
   * The sign-in had ended, and the portal is not asked again before this time. It may be renewed in another tab. The portal compares
   * the place with every call, so the next one reaches the same user's work or nothing.
   */
  let signedOutUntil = 0
  /** The portal takes no writing before this time. It still lets the user read and delete, also when the writings of a day are used up. */
  let notBefore = 0
  /** More bytes than this it does not take, as far as this page knows. */
  let most = Infinity

  async function call(address: string, options: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> } = {}): Promise<Response> {
    const askedAt = Date.now()
    if (isOver || askedAt < signedOutUntil) throw new Refused('not asked')
    const answer = await fetch(address, {
      ...options,
      headers: { ...options.headers, 'x-365-place': place },
      signal: AbortSignal.timeout(CALL_LIMIT_MS),
    })
    if (answer.ok) return answer
    const { code, version }: { code?: unknown; version?: string | null } = (await answer.json().catch(() => null))?.error ?? {}
    isOver = code === 'other_account'
    if (answer.status === 401) signedOutUntil = askedAt + ACCOUNT_PAUSE_MS
    notBefore = Math.max(notBefore, Date.now() + (Number(answer.headers.get('retry-after')) || 0) * 1000)
    throw new Refused(typeof code === 'string' ? code : `status ${answer.status}`, version)
  }

  return {
    async look() {
      const kept: List = await (await call(list)).json()
      if (!kept.keeps) return 'off'
      most = kept.itemBytes
      return { mark: kept.items.find(({ key }) => key === ITEM)?.version ?? null }
    },

    async read() {
      try {
        const answer = await call(work)
        const mark = answer.headers.get('x-365-version')
        if (mark === null) throw new Refused('no version')
        return { text: UTF_8.decode(await answer.arrayBuffer()), mark }
      } catch (e) {
        if (isRefusedAs('not_found', e)) return null
        throw e
      }
    },

    async replace(over, { text, mark }) {
      const body = new TextEncoder().encode(text)
      if (body.length > most) throw new Refused('item_too_large')
      if (Date.now() < notBefore) throw new Refused('not asked')
      try {
        await call(work, {
          method: 'PUT',
          headers: { 'content-type': 'text/plain; charset=utf-8', 'x-365-version': mark, 'x-365-over': over === null ? 'none' : named(over) },
          body,
          keepalive: body.length < KEEPALIVE_BELOW,
        })
        return true
      } catch (e) {
        if (isRefusedAs('item_too_large', e)) most = body.length - 1
        return thereInstead(e)
      }
    },

    async clear(over) {
      const headers = over === undefined ? undefined : { 'x-365-over': named(over) }
      const remove = (): Promise<true | Version> => call(work, { method: 'DELETE', headers }).then(() => true as const, thereInstead)
      const answer = await remove()
      // The very version that was to go: it arrived while the portal was answering, and nothing was deleted. Once more, and only once.
      return answer !== true && answer.mark === over ? remove() : answer
    },
  }
}
