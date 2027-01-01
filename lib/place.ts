import { createHash } from 'node:crypto'
import { getSlug } from '@/lib/config'
import type { AppUser } from '@/lib/user'

/**
 * The name of this user's own place in the browser's storage, for `lib/kept-work.ts`, and for whom a page says that it was made when it
 * asks the portal (`lib/portal-shelf.ts`). It is the same on every visit and another in every app, and it may go to the browser: it
 * does not say who the user is, which `user.id` does.
 *
 * Three repositories make the same one: this, the shared host for an app that needs no server (365-app-host, src/place.mjs), and the
 * portal, which refuses a page with another one (365-portal, lib/store/place.ts). Change none of them, nor the slug: what people
 * have kept could not be found any more.
 */
export const placeOf = (user: Pick<AppUser, 'id'>, slug = getSlug()): string => createHash('sha256').update(`${slug}\n${user.id}`).digest('base64url').slice(0, 22)
