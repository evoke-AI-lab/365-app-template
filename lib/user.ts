import 'server-only'
import { headers } from 'next/headers'
import { getMode } from '@/lib/config'
import { verifyIdentity } from '@/lib/identity'

export type AppUser = {
  id: string
  name: string
  userType: 'school' | 'personal' | 'local'
  schools: { id: string; name: string; role: 'ADMIN' | 'TEACHER' | 'STUDENT' }[]
  locale: 'zh-HK' | 'en'
  /** The portal's identity token, for calling the portal's AI gateway. Null in standalone mode. */
  token: string | null
}

const LOCAL_USER: AppUser = { id: 'local', name: 'Local user', userType: 'local', schools: [], locale: 'zh-HK', token: null }

/** The signed-in user, or null when there is none. Call it in every page and route that shows or changes user data. */
export async function getUser(): Promise<AppUser | null> {
  switch (getMode()) {
    case 'standalone':
      return LOCAL_USER
    case 'portal':
      return verifyIdentity((await headers()).get('x-365-identity'))
    default:
      return null // misconfigured: never fall back to the local user
  }
}
