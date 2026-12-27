import 'server-only'
import { AiError } from '@/lib/ai'
import { getUser, type AppUser } from '@/lib/user'

const NO_STORE = { 'cache-control': 'no-store' }
const fail = (status: number, code: string) => Response.json({ error: { code } }, { status, headers: NO_STORE })

type AiRoute<T> = {
  /** What the browser sent, checked, as your own type; null refuses it. Set a limit on every text here. */
  read: (body: Record<string, unknown>) => T | null
  /** Asks the AI: gives the stream of `streamChat`, or the data of `chatJson`. */
  answer: (input: T, user: AppUser, signal: AbortSignal) => Promise<ReadableStream<Uint8Array> | object>
}

/**
 * A POST route that asks the AI, for `useAnswer` in the browser (lib/use-answer.ts). It does what each such route must do: it
 * stops without a user, refuses a request from another site, checks the input with `read`, and answers a failure with its code alone.
 */
export function aiRoute<T>({ read, answer }: AiRoute<T>) {
  return async function POST(req: Request): Promise<Response> {
    // Under the portal, the user carries this request's identity token, which lib/ai.ts sends to the portal's AI gateway.
    // It stays on the server. Never put it (or an AI key) in a response, a page or a client component.
    const user = await getUser()
    if (!user) return fail(401, 'unauthenticated')
    // A cross-site HTML form cannot send this content type without a CORS preflight, so requiring it stops forged posts.
    if (!/^application\/json\s*(;|$)/i.test(req.headers.get('content-type') ?? '')) return fail(415, 'invalid_request')
    const input = read((await req.json().catch(() => null)) ?? {})
    if (input === null) return fail(400, 'invalid_request')

    try {
      const result = await answer(input, user, req.signal)
      if (!(result instanceof ReadableStream)) return Response.json(result, { headers: NO_STORE })
      return new Response(result, { headers: { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' } })
    } catch (e) {
      if (!(e instanceof AiError)) throw e
      // Only the code goes to the browser. A reader pressing Stop is not a failure.
      if (!req.signal.aborted) console.error(`[ai] ${new URL(req.url).pathname} ${e.code}: ${e.message}`)
      return fail(e.status, e.code)
    }
  }
}
