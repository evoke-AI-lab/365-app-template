import type { ReactNode } from 'react'
import { getBalance } from '@/lib/ai'
import { getBrandName, getCreditUrl, getMode, getPortalUrl, getRepoUrl, getSlug, manifest } from '@/lib/config'
import { t } from '@/lib/i18n'
import type { AppUser } from '@/lib/user'

/**
 * The frame around every page. Under the portal: a way back to it, the app name, the user's name, and the AI credit in an app that uses AI.
 * Standalone: the app name only. Links to the portal are plain <a>: it is another site, so <Link> would not work.
 */
export async function Shell({ user, children }: { user: AppUser; children: ReactNode }) {
  const locale = user.locale
  const portalUrl = getMode() === 'portal' ? getPortalUrl() : null
  const creditUrl = getCreditUrl()
  const balance = portalUrl && manifest.usesAi ? await getBalance(user) : null
  const brand = getBrandName()
  const repoUrl = getRepoUrl()

  return (
    <div className="shell">
      <header className="bar">
        <div className="bar-row">
          {portalUrl && (
            <a href={portalUrl} className="bar-back" aria-label={t(locale, 'back', { brand })}>
              <span aria-hidden="true">←</span> {brand}
            </a>
          )}
          <span className="bar-app">{manifest.name[locale]}</span>
          {portalUrl && (
            <span className="bar-end">
              {balance && creditUrl && (
                <a href={creditUrl} className="bar-credit">
                  {t(locale, 'credit', { percent: String(balance.leftPercent) })}
                </a>
              )}
              <span className="bar-user">{user.name}</span>
            </span>
          )}
        </div>
      </header>
      <main id="main" className="page">{children}</main>
      {repoUrl && (
        <footer className="foot">
          <a href={repoUrl} target="_blank" rel="noopener noreferrer">
            {t(locale, 'source')}<span className="sr-only">{t(locale, 'newTab')}</span>
          </a>
        </footer>
      )}
    </div>
  )
}

/** Shown instead of a page when there is no user: under the portal without a valid token, or misconfigured. */
export function Notice() {
  const misconfigured = getMode() === 'misconfigured'
  const brand = getBrandName()
  const href = `${getPortalUrl()}/${getSlug()}`
  const title = (key: 'openFrom' | 'notConfigured') =>
    (['zh-HK', 'en'] as const).map((l) => <h1 key={l} lang={l}>{t(l, key, { brand })}</h1>)
  return misconfigured ? (
    <main className="notice">{title('notConfigured')}</main>
  ) : (
    <main className="notice">
      {title('openFrom')}
      {(['zh-HK', 'en'] as const).map((l) => (
        <p key={l} lang={l}><a href={href}>{t(l, 'openLink', { brand })}</a></p>
      ))}
    </main>
  )
}
