import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { getUser, streamChat } = vi.hoisted(() => ({ getUser: vi.fn(), streamChat: vi.fn() }))
vi.mock('@/lib/user', () => ({ getUser }))
vi.mock('@/lib/ai', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ai')>()), streamChat }))

import { AiError } from '@/lib/ai'
import { POST } from '@/app/api/chat/route'

const user = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }
const post = (body: string, contentType: string | null = 'application/json') =>
  POST(new Request('http://localhost:3651/api/chat', { method: 'POST', body, headers: contentType ? { 'content-type': contentType } : {} }))
const textStream = (s: string) => new Response(s).body!

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue(user)
  streamChat.mockResolvedValue(textStream('你好'))
})

describe('POST /api/chat', () => {
  it('streams the answer as plain text, no-store, and passes the request signal on', async () => {
    const res = await post(JSON.stringify({ prompt: '  hello  ' }), 'application/json; charset=utf-8')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.text()).toBe('你好')
    const [calledUser, messages, opts] = streamChat.mock.calls[0]
    expect(calledUser).toBe(user)
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'hello' })
    expect(opts.signal).toBeInstanceOf(AbortSignal)
  })

  it('answers 401 without a user and calls no AI', async () => {
    getUser.mockResolvedValue(null)
    const res = await post(JSON.stringify({ prompt: 'hello' }))
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: { code: 'unauthenticated' } })
    expect(streamChat).not.toHaveBeenCalled()
  })

  it('answers 415 for anything but a JSON content type, so a cross-site form cannot post', async () => {
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonx', null]) {
      const res = await post(JSON.stringify({ prompt: 'hello' }), type)
      expect(res.status, String(type)).toBe(415)
      expect(await res.json()).toEqual({ error: { code: 'invalid_request' } })
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
    expect(streamChat).not.toHaveBeenCalled()
  })

  it('answers 400 unless the body is JSON with a prompt of 1 to 4000 characters', async () => {
    for (const body of ['not json', 'null', '5', '{}', '{"prompt":3}', '{"prompt":"   "}', JSON.stringify({ prompt: 'x'.repeat(4001) })]) {
      const res = await post(body)
      expect(res.status, body.slice(0, 20)).toBe(400)
      expect(await res.json()).toEqual({ error: { code: 'invalid_request' } })
    }
    expect((await post(JSON.stringify({ prompt: 'x'.repeat(4000) }))).status).toBe(200)
  })

  it("answers an AiError's status with only its code", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    streamChat.mockRejectedValue(new AiError('credit_exhausted', 'detail for the server log only'))
    const res = await post(JSON.stringify({ prompt: 'hello' }))
    expect(res.status).toBe(402)
    expect(await res.json()).toEqual({ error: { code: 'credit_exhausted' } })
  })

  it.each([
    [503, 'usage_unavailable'],
    [403, 'account_inactive'],
  ] as const)('answers %i with the code %s', async (status, code) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    streamChat.mockRejectedValue(new AiError(code))
    const res = await post(JSON.stringify({ prompt: 'hello' }))
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ error: { code } })
  })

  it('logs a failure, but not a reader who pressed Stop or left', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    streamChat.mockRejectedValue(new AiError('upstream_error', 'The AI provider answered HTTP 500.'))
    await post(JSON.stringify({ prompt: 'hello' }))
    expect(logged).toHaveBeenCalledTimes(1)

    logged.mockClear()
    const left = new AbortController()
    streamChat.mockImplementation(async () => {
      left.abort()
      throw new AiError('upstream_error', 'The AI call was cancelled.')
    })
    await POST(new Request('http://localhost:3651/api/chat', {
      method: 'POST', body: JSON.stringify({ prompt: 'hello' }), headers: { 'content-type': 'application/json' }, signal: left.signal,
    }))
    expect(logged).not.toHaveBeenCalled()
  })
})
