import { execFileSync } from 'node:child_process'
import type { NextConfig } from 'next'
import { getCreditUrl, getMode, getPortalUrl, getRepoUrl, getSlug } from './lib/config'

// Under the portal the app is served at /<slug>, so the base path and the allowed Server Action origin come from
// PORTAL_URL. Both are fixed when you build, so PORTAL_URL must be set for `pnpm build` too.
const portalUrl = getPortalUrl()
if (portalUrl && getMode() !== 'portal') {
  throw new Error(`PORTAL_URL must be an http:// or https:// address such as https://portal.example.org (got "${portalUrl}")`)
}
const basePath = portalUrl ? `/${getSlug()}` : ''

// Next.js reads this file at the start of `next dev` and `next build`, whatever the command around them is.
execFileSync(process.execPath, ['scripts/pdfjs.mjs'], { stdio: 'inherit' })

const config: NextConfig = {
  output: 'standalone',
  ...(portalUrl && { basePath }),
  // For code in the browser. None of these is secret.
  env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_CREDIT_URL: getCreditUrl() ?? '', NEXT_PUBLIC_REPO_URL: getRepoUrl() ?? '' },
  // Under the portal, Next's image optimiser cannot fetch the app's own images, so serve them as they are.
  images: { unoptimized: true },
  experimental: {
    // Stop `next dev` writing an AGENTS.md (agent rules and upgrade nudges) into the project.
    agentUpgrade: false,
    ...(portalUrl && { serverActions: { allowedOrigins: [new URL(portalUrl).host] } }),
  },
  agentRules: false,
}

export default config
