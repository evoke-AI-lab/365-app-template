import type { AiErrorCode } from '@/lib/ai'
import { t, type Key, type Locale } from '@/lib/i18n'

const TEXTS: Record<AiErrorCode | 'files_unreadable', Key> = {
  credit_exhausted: 'noCredit',
  ai_paused: 'aiPaused',
  rate_limited: 'rateLimited',
  usage_unavailable: 'usageUnavailable',
  account_inactive: 'accountInactive',
  answer_unusable: 'answerUnusable',
  // For whoever runs the portal or the app to put right: trying again does not help.
  ai_not_configured: 'aiOff',
  app_without_ai: 'aiOff',
  unauthenticated: 'reload',
  invalid_request: 'checkInput',
  request_too_large: 'checkInput',
  upstream_error: 'error',
  files_unreadable: 'filesUnreadable', // lib/use-answer.ts: nobody was asked
}

/**
 * Why the AI did not answer, in words, for the `error` of `useAnswer`. Without credit it leads to the portal's credit page;
 * without credit or while AI is paused, also to the app's source, to run it on one's own AI service. next.config.ts sets both
 * addresses when the app is built, and leaves out one that there is not.
 */
export function AiNotice({ code, locale }: { code: string; locale: Locale }) {
  const creditUrl = process.env.NEXT_PUBLIC_CREDIT_URL
  const repoUrl = process.env.NEXT_PUBLIC_REPO_URL
  const hasNoCredit = code === 'credit_exhausted'
  return (
    <p role="alert" className="error">
      <strong>{t(locale, TEXTS[code as keyof typeof TEXTS] ?? 'error')}</strong>
      {code === 'ai_paused' && <span>{t(locale, 'aiPausedWhy')}</span>}
      {hasNoCredit && creditUrl && <a href={creditUrl}>{t(locale, 'creditPage')}</a>}
      {repoUrl && (hasNoCredit || code === 'ai_paused') && (
        <a href={repoUrl} target="_blank" rel="noopener noreferrer">
          {t(locale, 'copyApp')}<span className="sr-only">{t(locale, 'newTab')}</span>
        </a>
      )}
    </p>
  )
}
