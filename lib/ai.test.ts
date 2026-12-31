import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { AiError, chatJson, getBalance, parseSse, streamChat } from '@/lib/ai'
import type { AppUser } from '@/lib/user'

const PORTAL = 'http://localhost:3650'
const portalUser: AppUser = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }
const localUser: AppUser = { id: 'local', name: 'Local user', userType: 'local', schools: [], locale: 'zh-HK', token: null }
const hello = [{ role: 'user' as const, content: 'hello' }]
const limits = { maxTokens: 50, signal: new AbortController().signal }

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
  vi.stubEnv('AI_REASONING_EFFORT', env.AI_REASONING_EFFORT ?? '')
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
    vi.stubEnv('AI_REASONING_EFFORT', 'none')
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(portalUser, hello, limits))

    expect(fetchMock.mock.calls[0][0]).toBe(`${PORTAL}/api/ai/v1/chat/completions`)
    expect(sentInit().method).toBe('POST')
    expect(sentHeaders().get('authorization')).toBe('Bearer identity-token')
    expect(sentBody()).toEqual({ messages: hello, stream: true, max_completion_tokens: 50 })
    expect(JSON.stringify(sentInit())).not.toContain('sk-must-not-be-used')
  })

  it('portal mode sends maxTokens as max_completion_tokens, never as max_tokens', async () => {
    portalMode()
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(portalUser, hello, limits))

    expect(sentBody()).toEqual({ messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('portal mode without a token refuses before calling anything', async () => {
    portalMode()
    await expect(streamChat({ ...portalUser, token: null }, hello, limits)).rejects.toMatchObject({ code: 'unauthenticated', status: 401 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('portal mode asks for the model that the app names, and for none when it names none or an empty one', async () => {
    portalMode()
    const sent = async (opts: { model?: string }) => {
      fetchMock.mockReset().mockResolvedValue(sse(['data: [DONE]\n\n']))
      await readAll(await streamChat(portalUser, hello, { ...limits, ...opts }))
      return sentBody()
    }
    const unnamed = { messages: hello, stream: true, max_completion_tokens: 50 }
    expect(await sent({ model: 'gpt-6-luna' })).toEqual({ model: 'gpt-6-luna', ...unnamed })
    expect(await sent({})).toEqual(unnamed)
    expect(await sent({ model: '' })).toEqual(unnamed)
  })

  it('standalone mode asks for AI_MODEL, whatever model the app names', async () => {
    standaloneMode()
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))
    await readAll(await streamChat(localUser, hello, { ...limits, model: 'gpt-6-luna' }))
    expect(sentBody()).toEqual({ model: 'mock-1', messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('standalone mode calls AI_BASE_URL with AI_API_KEY and AI_MODEL', async () => {
    standaloneMode()
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))

    await readAll(await streamChat(localUser, hello, limits))

    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:3660/v1/chat/completions')
    expect(sentHeaders().get('authorization')).toBe('Bearer sk-test-key')
    expect(sentHeaders().get('content-type')).toBe('application/json')
    expect(sentBody()).toEqual({ model: 'mock-1', messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('standalone mode sends AI_REASONING_EFFORT when it is set: some models think, hidden, before they answer', async () => {
    standaloneMode({ AI_REASONING_EFFORT: 'none' })
    fetchMock.mockResolvedValue(sse(['data: [DONE]\n\n']))
    await readAll(await streamChat(localUser, hello, limits))
    expect(sentBody()).toEqual({ model: 'mock-1', reasoning_effort: 'none', messages: hello, stream: true, max_completion_tokens: 50 })
  })

  it('sends pictures as they are, and with the detail that a service of one\'s own knows when it is set', async () => {
    const image_url = { url: 'data:image/png;base64,AAAA', detail: 'original' as const }
    const messages = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'File 1' }, { type: 'image_url' as const, image_url }] }]
    const sent = async () => {
      fetchMock.mockReset().mockResolvedValue(sse(['data: [DONE]\n\n']))
      await readAll(await streamChat(process.env.PORTAL_URL ? portalUser : localUser, messages, limits))
      return sentBody().messages
    }
    standaloneMode()
    expect(await sent()).toEqual(messages)
    vi.stubEnv('AI_PICTURE_DETAIL', 'high')
    expect(await sent()).toEqual([{ role: 'user', content: [{ type: 'text', text: 'File 1' }, { type: 'image_url', image_url: { ...image_url, detail: 'high' } }] }])
    portalMode()
    expect(await sent()).toEqual(messages)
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
    expect(await readAll(await streamChat(portalUser, hello, limits))).toBe('你好 world')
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
    const err = await streamChat(portalUser, hello, limits).catch((e) => e)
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
      const err = await streamChat(portalUser, hello, limits).catch((e) => e)
      expect(err, `${res.status} → ${code}`).toMatchObject({ code })
    }
  })

  it('standalone: a rejected key is upstream_error that says so without echoing the key; 429 is rate_limited', async () => {
    standaloneMode({ AI_API_KEY: 'sk-secret-value' })
    for (const status of [401, 403]) {
      fetchMock.mockResolvedValueOnce(Response.json({ error: { message: 'Incorrect API key provided: sk-secret-value' } }, { status }))
      const err = await streamChat(localUser, hello, limits).catch((e) => e)
      expect(err).toMatchObject({ code: 'upstream_error', status: 502 })
      expect(err.message).toContain('AI_API_KEY')
      expect(err.message).not.toContain('sk-secret-value')
    }
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 }))
    await expect(streamChat(localUser, hello, limits)).rejects.toMatchObject({ code: 'rate_limited' })
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'credit_exhausted' } }, { status: 402 }))
    await expect(streamChat(localUser, hello, limits)).rejects.toMatchObject({ code: 'upstream_error' })
  })

  it('standalone: what is too much for the model, or for a minute of the account, is request_too_large, so that files go in smaller parts', async () => {
    standaloneMode()
    for (const [status, error] of [
      [413, {}],
      [400, { code: 'context_length_exceeded' }],
      [429, { code: 'rate_limit_exceeded', message: 'Request too large for mock-1 on tokens per min (TPM): Limit 200000, Requested 250000.' }],
    ] as const) {
      fetchMock.mockResolvedValueOnce(Response.json({ error }, { status }))
      await expect(streamChat(localUser, hello, limits), String(status)).rejects.toMatchObject({ code: 'request_too_large', status: 413 })
    }
  })

  it('standalone without a key throws an error that names AI_API_KEY', async () => {
    standaloneMode({ AI_API_KEY: '' })
    const err = await streamChat(localUser, hello, limits).catch((e) => e)
    expect(err).toBeInstanceOf(AiError)
    expect(err).toMatchObject({ code: 'ai_not_configured', status: 503 }) // trying again does not help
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
    await expect(streamChat(portalUser, hello, limits)).rejects.toMatchObject({ code: 'upstream_error', status: 502 })
  })

  it('aborts the upstream request when the caller signal aborts', async () => {
    portalMode()
    fetchMock.mockResolvedValue(new Response(new ReadableStream()))
    const caller = new AbortController()
    await streamChat(portalUser, hello, { ...limits, signal: caller.signal })
    const upstream = sentInit().signal!
    expect(upstream.aborted).toBe(false)
    caller.abort()
    expect(upstream.aborted).toBe(true)
  })

  it('aborts the upstream request when the returned stream is cancelled', async () => {
    portalMode()
    fetchMock.mockResolvedValue(new Response(new ReadableStream()))
    const stream = await streamChat(portalUser, hello, limits)
    await stream.cancel()
    expect(sentInit().signal!.aborted).toBe(true)
  })
})

describe('chatJson', () => {
  type Quiz = { question: string; answer: number }
  const schema = { type: 'object', properties: { question: { type: 'string' }, answer: { type: 'integer' } }, required: ['question', 'answer'], additionalProperties: false }
  const read = (v: unknown): Quiz | null => ((v as Quiz)?.answer > 0 ? (v as Quiz) : null)
  const ask = (opts = {}) => chatJson(portalUser, hello, { name: 'quiz', schema, read }, { ...limits, ...opts })
  const answers = (choice: object) => fetchMock.mockResolvedValueOnce(Response.json({ choices: [{ index: 0, finish_reason: 'stop', ...choice }] }))

  it('asks the portal for an answer in the shape that is named, and gives it as data', async () => {
    portalMode()
    answers({ message: { content: '{"question":"1+1?","answer":2}' } })
    expect(await ask({ maxTokens: 300 })).toEqual({ question: '1+1?', answer: 2 })
    expect(fetchMock.mock.calls[0][0]).toBe(`${PORTAL}/api/ai/v1/chat/completions`)
    expect(sentHeaders().get('authorization')).toBe('Bearer identity-token')
    expect(sentBody()).toEqual({
      messages: hello,
      stream: false,
      response_format: { type: 'json_schema', json_schema: { name: 'quiz', strict: true, schema } },
      max_completion_tokens: 300,
    })
  })

  it('asks the portal for the model that the app names', async () => {
    portalMode()
    answers({ message: { content: '{"question":"1+1?","answer":2}' } })
    await ask({ model: 'gpt-6-luna' })
    expect(sentBody().model).toBe('gpt-6-luna')
  })

  it.each([
    ['cut off at the limit, also when it happens to be whole', { finish_reason: 'length', message: { content: '{"question":"1+1?","answer":2}' } }],
    ['refused by the model', { message: { content: null, refusal: 'I cannot help with that.' } }],
    ['no JSON', { message: { content: 'Here is your quiz' } }],
    ['not what `read` takes', { message: { content: '{"question":"1+1?","answer":0}' } }],
    ['without a text', { message: {} }],
  ])('an answer that is %s is answer_unusable, and its text is not in the error', async (_, choice) => {
    portalMode()
    answers(choice)
    const err = await ask().catch((e) => e)
    expect(err).toBeInstanceOf(AiError)
    expect(err).toMatchObject({ code: 'answer_unusable', status: 502 })
    expect(err.message).not.toMatch(/1\+1|Here is|cannot help/)
  })

  it('a refusal of the portal keeps its code, and an answer that breaks off is upstream_error', async () => {
    portalMode()
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'credit_exhausted' } }, { status: 402 }))
    await expect(ask()).rejects.toMatchObject({ code: 'credit_exhausted', status: 402 })
    fetchMock.mockResolvedValueOnce(new Response('{"choices":['))
    await expect(ask()).rejects.toMatchObject({ code: 'upstream_error' })
  })

  it('stops with the caller, who does not wait for the answer any more', async () => {
    portalMode()
    answers({ message: { content: '{"question":"1+1?","answer":2}' } })
    const caller = new AbortController()
    await ask({ signal: caller.signal })
    expect(sentInit().signal).toBe(caller.signal)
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
