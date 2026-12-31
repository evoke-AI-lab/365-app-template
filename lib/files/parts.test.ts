import { describe, expect, it } from 'vitest'
import { readAttached } from './parts'

const picture = (url: unknown, detail: unknown = 'high') => ({ type: 'image_url', image_url: { url, detail } })
const PNG = 'data:image/png;base64,AAAA'

const attached = (parts: unknown, step: unknown = 'answer') => readAttached({ step, parts })

describe('readAttached', () => {
  it('takes texts and pictures as data, and nothing that came along with them', () => {
    expect(attached([])).toEqual({ step: 'answer', parts: [] })
    expect(attached([{ type: 'text', text: 'File 1', role: 'system' }, { ...picture(PNG, 'original'), extra: 1 }], 'notes'))
      .toEqual({ step: 'notes', parts: [{ type: 'text', text: 'File 1' }, picture(PNG, 'original')] })
  })

  it('refuses all of it for one part that is something else, such as a picture at a web address', () => {
    for (const part of [picture('https://example.com/a.png'), picture('data:text/html;base64,AAAA'), picture(PNG, 'auto'), picture(5), { type: 'image_url' }, { type: 'text' }, { type: 'file', file: {} }, 'text', null])
      expect(attached([{ type: 'text', text: 'a' }, part]), JSON.stringify(part)).toBeNull()
    for (const value of [undefined, null, {}, 'text']) expect(attached(value)).toBeNull()
    for (const value of [null, 'text', [], { parts: [] }, { step: 'all', parts: [] }]) expect(readAttached(value)).toBeNull()
  })
})
