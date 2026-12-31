import { describe, expect, it } from 'vitest'
import type { ContentPart } from '@/lib/ai'
import { inBatches } from './batches'
import type { Piece } from './types'

async function* from(pieces: Piece[]) {
  yield* pieces
}
async function batches(pieces: Piece[]): Promise<ContentPart[][]> {
  const found = await Array.fromAsync(inBatches(from(pieces)))
  expect(found.map(({ isLast }) => isLast)).toEqual([...found.slice(1).map(() => false), true])
  return found.map(({ parts }) => parts)
}
const picture = (n: number, detail: 'high' | 'original' = 'high', bytes = 100) => ({ label: `File ${n}`, picture: { url: 'x'.repeat(bytes), detail } })
const texts = (batch: ContentPart[]) => batch.flatMap((p) => (p.type === 'text' ? [p.text] : []))

describe('inBatches', () => {
  it('puts what is small into one request, each picture after its name', async () => {
    expect(await batches([{ label: 'File 1', text: 'hello' }, picture(2, 'original')])).toEqual([
      [{ type: 'text', text: 'File 1:\nhello' }, { type: 'text', text: 'File 2' }, { type: 'image_url', image_url: { url: 'x'.repeat(100), detail: 'original' } }],
    ])
    expect(await batches([])).toEqual([[]])
  })

  it('begins a new one before a request could cost too much, or be too large, and loses and repeats nothing', async () => {
    for (const [pieces, sizes] of [
      [Array.from({ length: 100 }, (_, n) => picture(n)), [83, 17]], // 83 × 3,000 tokens and their names
      [Array.from({ length: 8 }, (_, n) => picture(n, 'original')), [6, 2]],
      [Array.from({ length: 5 }, (_, n) => picture(n, 'original', 4_000_000)), [2, 2, 1]],
    ] as const) {
      const found = await batches([...pieces])
      expect(found.map((b) => b.length / 2)).toEqual(sizes)
      expect(found.flatMap(texts)).toEqual(pieces.map((p) => p.label))
    }
  })

  it('cuts a long text at the ends of lines, and says which part each one is', async () => {
    const lines = Array.from({ length: 30_000 }, (_, n) => `第 ${n} 行`).join('\n')
    const found = await batches([{ label: 'File 1', text: lines }])
    expect(found.length).toBeGreaterThan(1)
    const parts = found.flatMap(texts)
    expect(parts[1]).toMatch(new RegExp(`^File 1 \\(part 2 of ${parts.length}\\):\\n第 \\d+ 行\\n`))
    expect(parts.map((t) => t.slice(t.indexOf('\n') + 1)).join('')).toBe(lines)
    for (const batch of found) expect(new TextEncoder().encode(JSON.stringify(batch)).length).toBeLessThan(260_000)
  })

  it('cuts a text without lines too, and no character in half', async () => {
    const text = '😀'.repeat(40_000)
    const parts = (await batches([{ label: 'File 1', text }])).flatMap(texts).map((t) => t.slice(t.indexOf('\n') + 1))
    expect(parts.length).toBeGreaterThan(2)
    expect(parts.join('')).toBe(text)
    for (const part of parts) expect(part).not.toMatch(/^[\udc00-\udfff]|[\ud800-\udbff]$/)
  })

  it('reads no further than it has to: a folder of a thousand photos is never all in memory', async () => {
    let read = 0
    async function* many() {
      for (;;) yield picture(++read, 'original')
    }
    const batch = inBatches(many(), () => read === 9)
    await batch.next()
    expect(read).toBe(7)
    expect((await batch.next()).done).toBe(true) // somebody pressed Stop: it goes no further than the piece it was at
    expect(read).toBe(9)
  })
})
