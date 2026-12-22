import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Notice, Shell } from '@/components/Shell'
import { getBrandName, manifest } from '@/lib/config'
import { getUser } from '@/lib/user'
import './globals.css'

/** The tab title: this app's name (from 365.json) in the user's language, then the brand if there is one. */
export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getUser())?.locale ?? 'zh-HK'
  const brand = getBrandName()
  return { title: manifest.name[locale] + (brand && ` – ${brand}`) }
}
// Every page shows the user of the current request, so none may be rendered once at build time and reused.
export const dynamic = 'force-dynamic'

export default async function RootLayout({ children }: { children: ReactNode }) {
  // This only decides what the frame shows. Next renders each page on its own, not inside this layout, so a page that
  // skips its own getUser() check would still run and send its output. See app/page.tsx.
  const user = await getUser()
  return (
    <html lang={user?.locale ?? 'zh-HK'}>
      <body>{user ? <Shell user={user}>{children}</Shell> : <Notice />}</body>
    </html>
  )
}
