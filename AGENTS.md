# 365 app template

A light Next.js 16 starter for an app that runs under the 365 portal or on its own. It has no database, no login code and
no key. `README.md` has the details, in Chinese and English.

Is this a copy, for your own app? Then describe your app here instead, and keep the rules below.

## Commands

| Command | When |
|---|---|
| `pnpm dev` | Development server, http://localhost:3651 |
| `pnpm exec vitest run lib/ai.test.ts` | One test file, while you work |
| `pnpm test` | All tests |
| `pnpm build` | Build to run on its own, with the type check |
| `PORTAL_URL=https://example.invalid pnpm build` | Build for the portal |

There is no linter or formatter: write like the code around you.

## Done means

- `pnpm test` and **both** builds pass. The same code must work at `/` and under `/<slug>`.
- New behaviour, or a fixed bug, has a test that failed before the change.
- You say plainly what you did not run or could not check.

## Rules that are easy to break

All apps share the portal's web address, so one careless app can harm the others. The reasons are in `README.md`, "Rules
when living under 365".

- **Next.js 16 is not the version you remember.** `proxy.ts` is what used to be middleware. The documentation for the
  installed version is in `node_modules/next/dist/docs/`.
- **Every page and route with anything about a user calls `getUser()` itself and stops on `null`.** Neither a layout nor
  `proxy.ts` is enough. A route that changes something also requires `content-type: application/json`.
- **The identity token stays on the server.** Never pass the whole `user` to a client component, and never put
  `x-365-identity`, `user.token` or an AI key in a response or a log.
- **Call the AI only on the server, through `streamChat()`.** Never add a provider's SDK or a key for use under 365.
- **Addresses in browser code start with `process.env.NEXT_PUBLIC_BASE_PATH`.** Links to the portal or another app are a
  plain `<a>`, not `<Link>`.
- **Browser storage keys go through `storageKey()`.** Store nothing private and nothing a user typed: other apps and the
  next person on a shared computer can read it. Set no cookie with the path `/`.
- **No service worker** under the portal: it answers 403, and the page must still work.
- **Text on screen** goes into `lib/i18n.ts`, in `zh-HK` and `en`. Chinese is written Chinese in Hong Kong wording, not
  spoken Cantonese. A change to `README.md` goes into both languages.
- **The `slug` in `365.json` cannot change** once the app is registered at the portal.

## Git

- Work on a branch and open a pull request. In StarlingMind's repositories only an owner merges, after a review, and only
  the reviewed `main` runs under 365.
- Never commit a secret, a person's name or an email address. `.env.local` stays out of git.
