import { describe, expect, it } from 'vitest'
import { getSlug } from '@/lib/config'
import { storageKey } from '@/lib/storage'

describe('storageKey', () => {
  it('storageKey prefixes with the slug', () => expect(storageKey('last-prompt')).toBe(`${getSlug()}:last-prompt`))
})
