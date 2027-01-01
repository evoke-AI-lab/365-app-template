import { getSlug } from '@/lib/config'

/**
 * A key for localStorage or sessionStorage, or the name of a database (lib/browser-shelf.ts has the only one). Every app
 * under the portal shares one domain, so one browser storage: starting each key with this app's slug stops apps overwriting each
 * other's keys. It does not hide anything (every app can read every key), so never store anything private there. It also
 * outlives sign-out, so on a shared computer the next person sees it: keep what users type out of it.
 */
export function storageKey(name: string): string {
  return `${getSlug()}:${name}`
}
