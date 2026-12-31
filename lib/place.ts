import { createHash } from 'node:crypto'
import { getSlug } from '@/lib/config'
import type { AppUser } from '@/lib/user'

/**
 * The name of this user's own place in the browser's storage, for `lib/kept-work.ts`. It is the same on every visit and another in
 * every app, and it may go to the browser: it does not say who the user is, which `user.id` does.
 *
 * The shared host of 365 makes the same one for an app that needs no server (365-app-host, `placeOf` in src/identity.mjs). Change
 * neither, nor the slug: what is kept in people's browsers could not be found any more.
 */
export const placeOf = (user: Pick<AppUser, 'id'>, slug = getSlug()): string => createHash('sha256').update(`${slug}\n${user.id}`).digest('base64url').slice(0, 22)
