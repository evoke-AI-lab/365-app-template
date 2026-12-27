import { Notice } from '@/components/Shell'
import { Classroom } from '@/app/Classroom'
import { getUser } from '@/lib/user'
import { selectView, assetUrl } from '@/lib/lesson'
import { manifest } from '@/lib/config'

type Query = Promise<{ view?: string | string[] }>

export default async function Home({ searchParams }: { searchParams: Query }) {
  const user = await getUser()
  if (!user) return <Notice />
  const { key, className, markup } = selectView((await searchParams).view)
  return (
    <Classroom
      lesson={key} bodyClass={className} markup={markup} title={manifest.name[user.locale]}
      locale={user.locale} css={assetUrl(key, 'css')} script={assetUrl(key, 'js')}
    />
  )
}
