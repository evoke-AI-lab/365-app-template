import { beforeEach, describe, expect, it, vi } from 'vitest'

// Tests for the demo's route. Delete this file with it; what every AI route does is tested in lib/ai-route.test.ts.

vi.mock('server-only', () => ({}))
const { getUser, streamChat } = vi.hoisted(() => ({ getUser: vi.fn(), streamChat: vi.fn() }))
vi.mock('@/lib/user', () => ({ getUser }))
vi.mock('@/lib/ai', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ai')>()), streamChat }))

import { POST } from '@/app/api/chat/route'

const user = { id: 'u1', name: 'Chan Tai Man', userType: 'school', schools: [], locale: 'en', token: 'identity-token' }
const post = (body: string) => POST(new Request('http://localhost:3651/api/chat', { method: 'POST', body, headers: { 'content-type': 'application/json' } }))
const textStream = (s: string) => new Response(s).body!

beforeEach(() => {
  vi.clearAllMocks()
  getUser.mockResolvedValue(user)
  streamChat.mockResolvedValue(textStream('你好'))
})

describe('POST /api/chat', () => {
  it('asks the AI with the prompt, trimmed, and a limit on the answer', async () => {
    const res = await post(JSON.stringify({ prompt: '  hello  ' }))
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('你好')
    const [calledUser, messages, opts] = streamChat.mock.calls[0]
    expect(calledUser).toBe(user)
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'hello' })
    expect(opts).toEqual({ maxTokens: 1000, signal: expect.any(AbortSignal) })
  })

  it('answers 400 unless the body is JSON with a prompt of 1 to 4000 characters', async () => {
    for (const body of ['not json', 'null', '5', '{}', '{"prompt":3}', '{"prompt":"   "}', JSON.stringify({ prompt: 'x'.repeat(4001) })]) {
      const res = await post(body)
      expect(res.status, body.slice(0, 20)).toBe(400)
      expect(await res.json()).toEqual({ error: { code: 'invalid_request' } })
    }
    expect((await post(JSON.stringify({ prompt: 'x'.repeat(4000) }))).status).toBe(200)
  })

  it('takes files, and allows a longer answer about them', async () => {
    const parts = [{ type: 'text', text: 'File 1:\nhello' }]
    expect((await post(JSON.stringify({ prompt: 'What is this?', attached: { step: 'answer', parts } }))).status).toBe(200)
    const [, messages, opts] = streamChat.mock.calls[0]
    expect(messages.at(-1)).toEqual({ role: 'user', content: [...parts, { type: 'text', text: 'What is this?' }] })
    expect(opts.maxTokens).toBe(3000)
  })
})
