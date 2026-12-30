import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }))
import { readAnswer } from '@/lib/use-answer'

const fetchMock = vi.fn<typeof fetch>()
beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/quiz')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function ask(signal = new AbortController().signal) {
  const shown: unknown[] = []
  const error = await readAnswer('/api/chat', { prompt: 'hello' }, signal, (a) => shown.push(a))
  return { error, answer: shown.at(-1) }
}

describe('readAnswer', () => {
  it('posts JSON to the app\'s own route under its base path, and gives the text as it comes', async () => {
    fetchMock.mockResolvedValue(new Response('你好 world'))
    expect(await ask()).toEqual({ error: null, answer: '你好 world' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/quiz/api/chat')
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"prompt":"hello"}' })
  })

  it('gives data as it is, when the route answers JSON', async () => {
    fetchMock.mockResolvedValue(Response.json({ question: '1+1?', answer: 2 }))
    expect(await ask()).toEqual({ error: null, answer: { question: '1+1?', answer: 2 } })
  })

  it('answers the code of a refusal, and a general one when there is none or the network fails', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: 'credit_exhausted' } }, { status: 402 }))
    expect(await ask()).toEqual({ error: 'credit_exhausted', answer: undefined })
    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 502 }))
    expect((await ask()).error).toBe('error')
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    expect((await ask()).error).toBe('error')
  })

  it('says that there were too many when the portal has no room for more at the moment', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503, headers: { 'retry-after': '30' } }))
    expect((await ask()).error).toBe('rate_limited')
  })

  it('keeps what was written when the answer breaks off, and says that it did', async () => {
    let n = 0
    fetchMock.mockResolvedValue(new Response(new ReadableStream({ pull: (c) => (n++ ? c.error(new Error('gone')) : c.enqueue(new TextEncoder().encode('half'))) })))
    expect(await ask()).toEqual({ error: 'error', answer: 'half' })
  })

  it('a reader who presses Stop has made no error', async () => {
    const run = new AbortController()
    fetchMock.mockImplementation(async () => {
      run.abort()
      throw new DOMException('stopped', 'AbortError')
    })
    expect((await ask(run.signal)).error).toBeNull()
  })
})
