import 'server-only'
import { getMode, getPortalUrl } from '@/lib/config'
import type { AppUser } from '@/lib/user'

const STATUS = {
  invalid_request: 400,
  unauthenticated: 401,
  credit_exhausted: 402,
  account_inactive: 403,
  app_without_ai: 403,
  request_too_large: 413,
  rate_limited: 429,
  upstream_error: 502,
  answer_unusable: 502,
  ai_paused: 503,
  ai_not_configured: 503,
  usage_unavailable: 503,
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

/**
 * A part of what a user sends: a text, or a picture as `data:image/jpeg;base64,…` (PNG, JPEG, WebP or GIF). The portal refuses
 * a web address. `low` is a glance, `high` reads a page of a book, and only `original` keeps small print: it costs up to ten
 * times as much. lib/files/ makes these parts from any file.
 */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail: 'low' | 'high' | 'original' } }
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] }

/** `maxTokens` and `signal` are required, because each answer costs the user something. */
type Options = {
  /**
   * The longest answer, in tokens. Sent as `max_completion_tokens`, because newer OpenAI models refuse the old `max_tokens`. A
   * model that reasons before it answers counts that hidden text too, so a small limit can leave no answer at all. A service
   * that knows only `max_tokens` may refuse this or ignore it: use that name in `callAi` then.
   */
  maxTokens: number
  /**
   * Pass the request's own signal, so that nothing goes on for a reader who has left or pressed Stop. On your own service that
   * ends the cost too. The portal lets the answer finish, because only then the provider says what it cost: `maxTokens` is what
   * keeps a call cheap there.
   */
  signal: AbortSignal
  /**
   * The model to ask the portal for, by the portal's name for it. The app gets it when a super admin has ticked it for this app
   * and it is switched on; otherwise the app's default in the portal, or else the portal's. The app is not told which model
   * answered: `streamChat` gives the text, `chatJson` what `read` returns. An empty string counts as not given. Standalone it is
   * not looked at: `AI_MODEL` decides there, because the portal's names mean nothing to another provider.
   */
  model?: string
}

/**
 * Ask the AI and get its answer as a stream of UTF-8 text, as it is written. Throws `AiError`. Cancelling the stream, or
 * aborting `signal`, ends the call.
 */
export async function streamChat(user: AppUser, messages: ChatMessage[], { maxTokens, signal, model }: Options): Promise<ReadableStream<Uint8Array>> {
  const cancelled = new AbortController()
  const res = await callAi(user, { messages, stream: true }, { maxTokens, model, signal: AbortSignal.any([signal, cancelled.signal]) })
  if (!res.body) throw new AiError('upstream_error', 'The AI service answered without a body.')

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

/** What the answer has to look like: a name for it (letters, digits, `_` and `-`), its JSON schema, and `read`. */
export type Shape<T> = {
  name: string
  /** For OpenAI's strict mode: the outermost is an object, every object has `additionalProperties: false`, and all of its fields are `required`. */
  schema: Record<string, unknown>
  /** The answer as your own type, or null when it is not one. Check here what a schema cannot say, such as "one answer is right". */
  read: (value: unknown) => T | null
}

/**
 * Ask the AI for data instead of text, such as the questions of a quiz: the whole answer at once, in the shape that you name.
 * Throws `AiError`; `answer_unusable` when the answer was cut off at the limit, refused by the model, or not in that shape. It
 * has been paid for then, so ask the user before you try again.
 */
export async function chatJson<T>(user: AppUser, messages: ChatMessage[], { name, schema, read }: Shape<T>, opts: Options): Promise<T> {
  const response_format = { type: 'json_schema', json_schema: { name, strict: true, schema } }
  const res = await callAi(user, { messages, stream: false, response_format }, opts)
  const choice = (await res.json().catch(() => null))?.choices?.[0]
  if (!choice) throw new AiError('upstream_error', 'The AI answer broke off.')
  if (choice.finish_reason === 'length') throw new AiError('answer_unusable', 'The AI answer was cut off at the limit of its length: ask for less, or allow more tokens.')
  if (choice.message?.refusal) throw new AiError('answer_unusable', 'The model refused to answer.')
  const answer = read(parseJson(choice.message?.content))
  if (answer === null) throw new AiError('answer_unusable', `The AI answer is not a "${name}".`)
  return answer
}

const parseJson = (text: unknown): unknown => {
  try {
    return typeof text === 'string' ? JSON.parse(text) : null
  } catch {
    return null
  }
}

/**
 * The one place that calls an AI service. Under the portal that is the portal's AI gateway, with the user's identity token: the
 * portal decides the model (a call may name one), holds the key and counts the use. Standalone it is your own
 * OpenAI-compatible service (AI_BASE_URL, AI_API_KEY, AI_MODEL). Gives an answer that is ok, or throws `AiError`.
 */
async function callAi(user: AppUser, body: { messages: ChatMessage[]; stream: boolean; response_format?: object }, { maxTokens, signal, model }: Options): Promise<Response> {
  const { url, key, own, detail } = target(user)
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...(own ?? (model ? { model } : {})), ...body, messages: withDetail(body.messages, detail), max_completion_tokens: maxTokens }),
      signal,
      cache: 'no-store',
    })
  } catch {
    throw new AiError('upstream_error', signal.aborted ? 'The AI call was cancelled.' : 'Could not reach the AI service.')
  }
  if (!res.ok) throw await toAiError(res, own !== undefined)
  return res
}

/** The share of the user's AI credit still left under the portal, in percent; null in standalone mode or when it cannot be read (never throws). */
export async function getBalance(user: AppUser): Promise<{ leftPercent: number } | null> {
  const portalUrl = getPortalUrl()
  if (getMode() !== 'portal' || !portalUrl || !user.token) return null
  try {
    const res = await fetch(`${portalUrl}/api/ai/v1/balance`, {
      headers: { authorization: `Bearer ${user.token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) return null
    const used = (await res.json())?.used_percent
    return Number.isInteger(used) && used >= 0 && used <= 100 ? { leftPercent: 100 - used } : null
  } catch {
    return null
  }
}

/**
 * `own`: what a service of one's own has to be told, and `detail`: the one it knows. Standalone only: under the portal it
 * decides these itself, but a call may name a model.
 */
type Target = { url: string; key: string; own?: { model: string; reasoning_effort?: string }; detail?: string }

/** Every picture with this `detail`, for a service that does not know `original`. */
function withDetail(messages: ChatMessage[], detail?: string): object[] {
  if (!detail) return messages
  const part = (p: ContentPart) => (p.type === 'image_url' ? { ...p, image_url: { ...p.image_url, detail } } : p)
  return messages.map((m) => (typeof m.content === 'string' ? m : { ...m, content: m.content.map(part) }))
}

function target(user: AppUser): Target {
  const mode = getMode()
  if (mode === 'portal') {
    if (!user.token) throw new AiError('unauthenticated', 'No identity token: pass the user from getUser() in this request.')
    return { url: `${getPortalUrl()}/api/ai/v1/chat/completions`, key: user.token }
  }
  if (mode === 'misconfigured') throw new AiError('upstream_error', 'This app was built for the portal but PORTAL_URL is not set.')

  const env = { AI_BASE_URL: process.env.AI_BASE_URL?.trim(), AI_API_KEY: process.env.AI_API_KEY?.trim(), AI_MODEL: process.env.AI_MODEL?.trim() }
  const missing = Object.keys(env).filter((k) => !env[k as keyof typeof env])
  if (missing.length) {
    throw new AiError(
      'ai_not_configured',
      `Standalone mode needs ${missing.join(', ')} in the environment to call the AI: in .env.local for \`pnpm dev\`, ` +
        "or in the server's environment for `pnpm start` (`pnpm start` does not read .env.local).",
    )
  }
  const effort = process.env.AI_REASONING_EFFORT?.trim()
  const own = { model: env.AI_MODEL!, ...(effort && { reasoning_effort: effort }) }
  return { url: `${env.AI_BASE_URL!.replace(/\/+$/, '')}/chat/completions`, key: env.AI_API_KEY!, own, detail: process.env.AI_PICTURE_DETAIL?.trim() }
}

/** Never copies the provider's own message: some providers repeat part of the key in it. */
async function toAiError(res: Response, standalone: boolean): Promise<AiError> {
  const body = await res.json().catch(() => null)
  if (standalone) {
    if (res.status === 401 || res.status === 403) return new AiError('upstream_error', `The AI provider rejected AI_API_KEY (HTTP ${res.status}).`)
    // OpenAI has the last two for what is more than the model takes, or more than the account may send in a whole minute.
    if (res.status === 413 || body?.error?.code === 'context_length_exceeded' || (res.status === 429 && /^Request too large/.test(body?.error?.message))) {
      return new AiError('request_too_large', `The AI provider takes less than this at once (HTTP ${res.status}).`)
    }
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
