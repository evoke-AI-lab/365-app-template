import { DemoForm } from '@/app/DemoForm'
import { Notice } from '@/components/Shell'
import { getRepoUrl, manifest } from '@/lib/config'
import { getUser } from '@/lib/user'

// The demo: replace this page with your own app.
export default async function Home() {
  // The rule for every page and route handler that shows or does anything for a user: call getUser() first and stop
  // when it is null. proxy.ts is the gate; this check is the second lock. The layout's check does not protect pages.
  const user = await getUser()
  if (!user) return <Notice />
  return (
    <>
      <h1>{manifest.tagline[user.locale]}</h1>
      <DemoForm locale={user.locale} repoUrl={getRepoUrl()} />
    </>
  )
}
