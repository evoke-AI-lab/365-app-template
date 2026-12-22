import { AiError, streamChat } from '@/lib/ai'
import { getUser } from '@/lib/user'

const NO_STORE = { 'cache-control': 'no-store' }
const fail = (status: number, code: string) => Response.json({ error: { code } }, { status, headers: NO_STORE })

/** POST { prompt } → the AI's answer as plain text, streamed as it is written. */
export async function POST(req: Request) {
  // Under the portal, the user carries this request's identity token: streamChat sends it to the portal's AI gateway.
  // It stays on the server. Never put it (or an AI key) in a response, a page or a client component.
  const user = await getUser()
  if (!user) return fail(401, 'unauthenticated')
  // A cross-site HTML form cannot send this content type without a CORS preflight, so requiring it stops forged posts.
  if (!/^application\/json\s*(;|$)/i.test(req.headers.get('content-type') ?? '')) return fail(415, 'invalid_request')

  const { prompt } = (await req.json().catch(() => null)) ?? {}
  const text = typeof prompt === 'string' ? prompt.trim() : ''
  if (!text || text.length > 4000) return fail(400, 'invalid_request')

  try {
    const messages = [
      { role: 'system' as const, content: 'Answer clearly and briefly, in the language of the question.' },
      { role: 'user' as const, content: text },
    ]
    // Passing the request's signal stops the generation (and its cost) when the reader closes the page or presses Stop.
    const answer = await streamChat(user, messages, { signal: req.signal })
    return new Response(answer, { headers: { ...NO_STORE, 'content-type': 'text/plain; charset=utf-8' } })
  } catch (e) {
    if (!(e instanceof AiError)) throw e
    if (!req.signal.aborted) console.error(`[chat] ${e.code}: ${e.message}`) // a reader pressing Stop is not a failure
    return fail(e.status, e.code)
  }
}
