import 'server-only'
import { getMode, getPortalUrl } from '@/lib/config'
import type { AppUser } from '@/lib/user'

const STATUS = {
  invalid_request: 400,
  unauthenticated: 401,
  credit_exhausted: 402,
  request_too_large: 413,
  rate_limited: 429,
  upstream_error: 502,
  ai_paused: 503,
} as const

export type AiErrorCode = keyof typeof STATUS

/** A failed AI call. `code` and `status` are safe to show the browser; `message` is for the server log only. */
export class AiError extends Error {
  readonly status: number
  constructor(readonly code: AiErrorCode, message: string = code) {
    super(message)
    this.name = 'AiError'
    this.status = STATUS[code]
  }
}

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

/**
 * Ask the AI and get its answer as a stream of UTF-8 text, as it is written. Under the portal the call goes to the
 * portal's AI gateway with the user's identity token (the app holds no key); standalone it goes to your own
 * OpenAI-compatible provider (AI_BASE_URL, AI_API_KEY, AI_MODEL). Throws `AiError`. Cancelling the stream, or aborting
 * `opts.signal`, stops the generation upstream.
 *
 * `opts.maxTokens` is sent as `max_completion_tokens`, because newer OpenAI models refuse the old `max_tokens`. A model
 * that reasons before it answers counts that hidden text too, so a small limit can leave no answer at all.
 * A service that knows only `max_tokens` may refuse this or ignore it: use that name here then.
 */
export async function streamChat(
  user: AppUser,
  messages: ChatMessage[],
  opts: { maxTokens?: number; signal?: AbortSignal } = {},
): Promise<ReadableStream<Uint8Array>> {
  const { url, key, model, standalone } = target(user)
  const cancelled = new AbortController()
  const signal = opts.signal ? AbortSignal.any([opts.signal, cancelled.signal]) : cancelled.signal

  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...(model && { model }), messages, stream: true, ...(opts.maxTokens && { max_completion_tokens: opts.maxTokens }) }),
      signal,
      cache: 'no-store',
    })
  } catch {
    throw new AiError('upstream_error', signal.aborted ? 'The AI call was cancelled.' : 'Could not reach the AI service.')
  }
  if (!res.ok || !res.body) throw await toAiError(res, standalone)

  const reader = res.body.pipeThrough(sseToText()).getReader()
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch {
        controller.error(new AiError('upstream_error', 'The AI answer broke off.'))
      }
    },
    cancel() {
      cancelled.abort()
    },
  })
}

/** The user's AI credit under the portal; null in standalone mode or when it cannot be read (never throws). */
export async function getBalance(user: AppUser): Promise<{ remainingMicroUsd: number; grantedMicroUsd: number } | null> {
  const portalUrl = getPortalUrl()
  if (getMode() !== 'portal' || !portalUrl || !user.token) return null
  try {
    const res = await fetch(`${portalUrl}/api/ai/v1/balance`, {
      headers: { authorization: `Bearer ${user.token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return null
    const b = await res.json()
    const remaining = b?.remaining_micro_usd
    const granted = b?.granted_micro_usd
    return Number.isSafeInteger(remaining) && Number.isSafeInteger(granted) ? { remainingMicroUsd: remaining, grantedMicroUsd: granted } : null
  } catch {
    return null
  }
}

type Target = { url: string; key: string; model?: string; standalone: boolean }

function target(user: AppUser): Target {
  const mode = getMode()
  if (mode === 'portal') {
    if (!user.token) throw new AiError('unauthenticated', 'No identity token: pass the user from getUser() in this request.')
    return { url: `${getPortalUrl()}/api/ai/v1/chat/completions`, key: user.token, standalone: false }
  }
  if (mode === 'misconfigured') throw new AiError('upstream_error', 'This app was built for the portal but PORTAL_URL is not set.')

  const env = { AI_BASE_URL: process.env.AI_BASE_URL?.trim(), AI_API_KEY: process.env.AI_API_KEY?.trim(), AI_MODEL: process.env.AI_MODEL?.trim() }
  const missing = Object.keys(env).filter((k) => !env[k as keyof typeof env])
  if (missing.length) {
    throw new AiError(
      'upstream_error',
      `Standalone mode needs ${missing.join(', ')} in the environment to call the AI: in .env.local for \`pnpm dev\`, ` +
        "or in the server's environment for `pnpm start` (`pnpm start` does not read .env.local).",
    )
  }
  return { url: `${env.AI_BASE_URL!.replace(/\/+$/, '')}/chat/completions`, key: env.AI_API_KEY!, model: env.AI_MODEL, standalone: true }
}

/** Never copies the provider's own message: some providers repeat part of the key in it. */
async function toAiError(res: Response, standalone: boolean): Promise<AiError> {
  const body = await res.json().catch(() => null)
  if (standalone) {
    if (res.status === 401 || res.status === 403) return new AiError('upstream_error', `The AI provider rejected AI_API_KEY (HTTP ${res.status}).`)
    if (res.status === 429) return new AiError('rate_limited', 'The AI provider answered 429 (rate limit or quota).')
    return new AiError('upstream_error', `The AI provider answered HTTP ${res.status}.`)
  }
  // The gateway names its error in JSON; only that code, with its own status, is trusted. A bare status (say a 503 from
  // something in front of a portal that is down) says nothing about credit or the monthly budget: upstream_error.
  const named = body?.error?.code
  const code = typeof named === 'string' && Object.hasOwn(STATUS, named) && STATUS[named as AiErrorCode] === res.status ? (named as AiErrorCode) : null
  return new AiError(code ?? 'upstream_error', `The portal's AI gateway answered HTTP ${res.status}${code ? ` (${code})` : ' without one of its error codes'}.`)
}

/**
 * Read as much of an SSE text as has fully arrived: the `delta.content` text of each complete `data:` line, the
 * unfinished tail to keep for the next chunk, and whether `data: [DONE]` was seen. Pure, so it is easy to test.
 */
export function parseSse(buffered: string): { text: string; rest: string; done: boolean } {
  const lines = buffered.split('\n')
  const rest = lines.pop() ?? ''
  let text = ''
  for (const line of lines) {
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (data === '[DONE]') return { text, rest: '', done: true }
    try {
      const content = JSON.parse(data)?.choices?.[0]?.delta?.content
      if (typeof content === 'string') text += content
    } catch {
      // not JSON: skip it, like any other line we do not use
    }
  }
  return { text, rest, done: false }
}

/** SSE bytes in, answer text out. The streaming decoder keeps a character whose bytes are split across chunks whole. */
function sseToText(): TransformStream<Uint8Array, Uint8Array> {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let rest = ''
  let done = false
  const take = (s: string, controller: TransformStreamDefaultController<Uint8Array>) => {
    if (done) return
    const r = parseSse(rest + s)
    rest = r.rest
    done = r.done
    if (r.text) controller.enqueue(encoder.encode(r.text))
  }
  return new TransformStream({
    transform: (chunk, controller) => take(decoder.decode(chunk, { stream: true }), controller),
    flush: (controller) => take(decoder.decode() + '\n', controller),
  })
}
