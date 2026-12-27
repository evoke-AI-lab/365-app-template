import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { AiError, getBalance, parseSse, streamChat } from '@/lib/ai'
import type { AppUser } from '@/lib/user'

const PORTAL = 'http://localhost:3650'
const portalUser: AppUser = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }
const localUser: AppUser = { id: 'local', name: 'Local user', userType: 'local', schools: [], locale: 'zh-HK', token: null }
const hello = [{ role: 'user' as const, content: 'hello' }]

const fetchMock = vi.fn<typeof fetch>()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const portalMode = () => vi.stubEnv('PORTAL_URL', PORTAL)
function standaloneMode(env: Record<string, string> = {}) {
  vi.stubEnv('PORTAL_URL', '')
  vi.stubEnv('AI_BASE_URL', env.AI_BASE_URL ?? 'http://localhost:3660/v1/')
  vi.stubEnv('AI_API_KEY', env.AI_API_KEY ?? 'sk-test-key')
  vi.stubEnv('AI_MODEL', env.AI_MODEL ?? 'mock-1')
}

/** A streamed answer delivered in exactly these network chunks. */
function sse(chunks: (string | Uint8Array)[]): Response {
  const enc = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const x of chunks) c.enqueue(typeof x === 'string' ? enc.encode(x) : x)
      c.close()
    },
  })
  return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
}
const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text()
}

const sentInit = () => fetchMock.mock.calls[0][1]!
const sentBody = () => JSON.parse(sentInit().body as string)
const sentHeaders = () => new Headers(sentInit().headers)

describe('streamChat', () => {
  it('portal mode calls the gateway with the identity token and no model or key of its own', async () => {
    portalMode()
    vi.stubEnv('AI_API_KEY', 'sk-must-not-be-used')
    vi.stubEnv('AI_MODEL', 'model-must-not-be-sent')
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(portalUser, hello))

    expect(fetchMock.mock.calls[0][0]).toBe(`${PORTAL}/api/ai/v1/chat/completions`)
    expect(sentInit().method).toBe('POST')
    expect(sentHeaders().get('authorization')).toBe('Bearer identity-token')
    expect(sentBody()).toEqual({ messages: hello, stream: true })
    expect(JSON.stringify(sentInit())).not.toContain('sk-must-not-be-used')
  })

  it('portal mode sends maxTokens as max_completion_tokens, never as max_tokens', async () => {
    portalMode()
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(portalUser, hello, { maxTokens: 50 }))

    expect(sentBody()).toEqual({ messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('portal mode without a token refuses before calling anything', async () => {
    portalMode()
    await expect(streamChat({ ...portalUser, token: null }, hello)).rejects.toMatchObject({ code: 'unauthenticated', status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('standalone mode calls AI_BASE_URL with AI_API_KEY and AI_MODEL', async () => {
    standaloneMode()
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(localUser, hello, { maxTokens: 50 }))

    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3660/v1/chat/completions')
    expect(sentHeaders().get('authorization')).toBe('Bearer sk-test-key')
    expect(sentHeaders().get('content-type')).toBe('application/json')
    expect(sentBody()).toEqual({ model: 'mock-1', messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('turns SSE chunks into plain text and stops at [DONE]', async () => {
    portalMode()
    const line = delta('好 world')
    const bytes = new TextEncoder().encode(line)
    const cut = bytes.indexOf(0xe5) + 1 // inside the three bytes of 好
    fetchMock.mockResolvedValue(
      sse([
        `data: {"choices":[{"delta":{"role":"assistant","content":""}}]}\n\n`,
        delta('你'),
        bytes.slice(0, cut), // a data: line split mid-line and mid-character
        bytes.slice(cut),
        `data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n`,
        `data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\n`,
        'data: [DONE]\n\n',
        delta(' after done'),
      ]),
    )
    expect(await readAll(await streamChat(portalUser, hello))).toBe('你好 world')
  })

  it.each([
    [402, 'credit_exhausted'],
    [429, 'rate_limited'],
    [503, 'ai_paused'],
    [401, 'unauthenticated'],
    [400, 'invalid_request'],
    [413, 'request_too_large'],
    [500, 'upstream_error'],
    [502, 'upstream_error'],
    [503, 'usage_unavailable'],
    [403, 'account_inactive'],
    [403, 'app_without_ai'],
    [503, 'ai_not_configured'],
  ])('maps %i to %s', async (status, code) => {
    portalMode()
    fetchMock.mockResolvedValue(Response.json({ error: { code: status === 500 ? 'internal_error' : code, message: 'x' } }, { status }))
    const err = await streamChat(portalUser, hello).catch((e) => e)
    expect(err).toBeInstanceOf(AiError)
    expect(err).toMatchObject({ code, status: status === 500 ? 502 : status })
  })

  it('the gateway\'s own code decides; a status without a recognised code (a proxy in front of a downed portal) is upstream_error', async () => {
    portalMode()
    const cases: [Response, string][] = [
      [Response.json({ error: { code: 'ai_paused' } }, { status: 503 }), 'ai_paused'],
      [new Response('<html><body>503 Service Unavailable</body></html>', { status: 503, headers: { 'content-type': 'text/html' } }), 'upstream_error'],
      [Response.json({ message: 'down for maintenance' }, { status: 503 }), 'upstream_error'],
      [Response.json({ error: { code: 'credit_exhausted' } }, { status: 402 }), 'credit_exhausted'],
      [Response.json({ error: {} }, { status: 402 }), 'upstream_error'],
      [new Response('busy', { status: 429 }), 'upstream_error'],
      [Response.json({ error: { code: 'rate_limited' } }, { status: 429 }), 'rate_limited'],
    ]
    for (const [res, code] of cases) {
      fetchMock.mockResolvedValueOnce(res)
      const err = await streamChat(portalUser, hello).catch((e) => e)
      expect(err, `${res.status} → ${code}`).toMatchObject({ code })
    }
  })

  it('standalone: a rejected key is upstream_error that says so without echoing the key; 429 is rate_limited', async () => {
    standaloneMode({ AI_API_KEY: 'sk-secret-value' })
    for (const status of [401, 403]) {
      fetchMock.mockResolvedValueOnce(Response.json({ error: { message: 'Incorrect API key provided: sk-secret-value' } }, { status }))
      const err = await streamChat(localUser, hello).catch((e) => e)
      expect(err).toMatchObject({ code: 'upstream_error', status: 502 })
      expect(err.message).toContain('AI_API_KEY')
      expect(err.message).not.toContain('sk-secret-value')
    }
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 }))
    await expect(streamChat(localUser, hello)).rejects.toMatchObject({ code: 'rate_limited' })
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'credit_exhausted' } }, { status: 402 }))
    await expect(streamChat(localUser, hello)).rejects.toMatchObject({ code: 'upstream_error' })
  })

  it('standalone without a key throws an error that names AI_API_KEY', async () => {
    standaloneMode({ AI_API_KEY: '' })
    const err = await streamChat(localUser, hello).catch((e) => e)
    expect(err).toBeInstanceOf(AiError)
    expect(err.code).toBe('upstream_error')
    expect(err.message).toContain('AI_API_KEY')
    // True in both run modes: `pnpm dev` reads .env.local, `pnpm start` only the real environment.
    expect(err.message).toMatch(/in the environment/)
    expect(err.message).toMatch(/\.env\.local for `pnpm dev`/)
    expect(err.message).toMatch(/`pnpm start` does not read/)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('an unreachable AI service is upstream_error', async () => {
    portalMode()
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    await expect(streamChat(portalUser, hello)).rejects.toMatchObject({ code: 'upstream_error', status: 502 })
  })

  it('aborts the upstream request when the caller signal aborts', async () => {
    portalMode()
    fetchMock.mockResolvedValue(new Response(new ReadableStream()))
    const caller = new AbortController()
    await streamChat(portalUser, hello, { signal: caller.signal })
    const upstream = sentInit().signal!
    expect(upstream.aborted).toBe(false)
    caller.abort()
    expect(upstream.aborted).toBe(true)
  })

  it('aborts the upstream request when the returned stream is cancelled', async () => {
    portalMode()
    fetchMock.mockResolvedValue(new Response(new ReadableStream()))
    const stream = await streamChat(portalUser, hello)
    await stream.cancel()
    expect(sentInit().signal!.aborted).toBe(true)
  })
})

describe('parseSse', () => {
  it('returns the text of complete lines, keeps the unfinished tail and ignores chunks without content', () => {
    expect(parseSse('data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: {"choices":[{"del')).toEqual({
      text: 'a',
      rest: 'data: {"choices":[{"del',
      done: false,
    })
    expect(parseSse(': comment\r\ndata:{"choices":[{"delta":{"content":"b"}}]}\r\n\r\ndata: {"choices":[]}\n\n')).toEqual({ text: 'b', rest: '', done: false })
    expect(parseSse('data: not json\n\ndata: {"choices":[{"delta":{"content":7}}]}\n\n')).toEqual({ text: '', rest: '', done: false })
  })

  it('stops at [DONE]', () => {
    expect(parseSse(`${delta('x')}data: [DONE]\n\n${delta('y')}`)).toEqual({ text: 'x', rest: '', done: true })
  })
})

describe('getBalance', () => {
  it('returns the percentage left, from the percentage used that the portal tells the identity token', async () => {
    portalMode()
    fetchMock.mockResolvedValue(Response.json({ used_percent: 8, resets_at: null }))
    expect(await getBalance(portalUser)).toEqual({ leftPercent: 92 })
    expect(fetchMock.mock.calls[0][0]).toBe(`${PORTAL}/api/ai/v1/balance`)
    expect(sentHeaders().get('authorization')).toBe('Bearer identity-token')
  })

  it('takes a whole number from 0 to 100 and nothing else', async () => {
    portalMode()
    for (const [used_percent, left] of [[0, 100], [100, 0]]) {
      fetchMock.mockResolvedValueOnce(Response.json({ used_percent, resets_at: '2027-01-01T00:00:00Z' }))
      expect(await getBalance(portalUser), String(used_percent)).toEqual({ leftPercent: left })
    }
    const bad = [
      { granted_micro_usd: 5_000_000, spent_micro_usd: 10_000, remaining_micro_usd: 4_990_000, currency: 'USD' }, // the old answer
      { used_percent: '8' },
      { used_percent: 101 },
      { used_percent: -1 },
      { used_percent: 8.5 },
      { used_percent: null },
      null,
    ]
    for (const body of bad) {
      fetchMock.mockResolvedValueOnce(Response.json(body))
      expect(await getBalance(portalUser), JSON.stringify(body)).toBeNull()
    }
  })

  it('getBalance returns null in standalone and when the portal is unreachable', async () => {
    standaloneMode()
    expect(await getBalance(localUser)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    portalMode()
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect(await getBalance(portalUser)).toBeNull()
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'unauthenticated' } }, { status: 401 }))
    expect(await getBalance(portalUser)).toBeNull()
    fetchMock.mockResolvedValueOnce(new Response('not json'))
    expect(await getBalance(portalUser)).toBeNull()
  })
})
