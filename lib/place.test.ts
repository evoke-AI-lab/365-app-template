import { describe, expect, it } from 'vitest'
import { placeOf } from '@/lib/place'

describe('placeOf', () => {
  it('is what the shared host and the portal of 365 make too, so that work is still found when an app gets a server or no longer needs one', () => {
    // 365-app-host, test/files.test.mjs, and 365-portal, lib/store/place.test.ts, have the same line.
    expect(placeOf({ id: 'user-1' }, 'year-goals')).toBe('P8-XTrUQxJoLAJWhciCFu7')
  })

  it('is another for every user and in every app, and does not hold the id', () => {
    const places = [placeOf({ id: 'u1' }, 'one'), placeOf({ id: 'u2' }, 'one'), placeOf({ id: 'u1' }, 'two')]
    expect(new Set(places).size).toBe(3)
    expect(places.join()).not.toContain('u1')
  })
})
