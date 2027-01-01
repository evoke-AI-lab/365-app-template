import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import manifest from './365.json'
import pkg from './package.json'

// The rules of AGENTS.md that a machine can check: AI only on the one way that is counted, a user's work kept in one way only, no
// secret in git or in the browser, and the same packages for everybody. The files are the ones that git keeps or would take, so a
// copy without git is not checked.

const git = (...args: string[]) => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' }).split(/[\0\n]/).filter(Boolean)
const hasGit = existsSync(join(import.meta.dirname, '.git'))

type File = { path: string; text: string }
const read = (path: string): File => ({ path, text: readFileSync(join(import.meta.dirname, path), 'utf8') })
const files = hasGit ? git('ls-files', '-coz', '--exclude-standard').filter((p) => existsSync(join(import.meta.dirname, p))).map(read) : []
const code = files.filter(({ path }) => /\.[cm]?[jt]sx?$/.test(path) && !/\.test\.tsx?$/.test(path))
const codeButAi = code.filter(({ path }) => path !== 'lib/ai.ts')
const pathsWith = (pattern: RegExp, among: File[]) => among.filter(({ text }) => pattern.test(text)).map(({ path }) => path)

/** Packages that call an AI by themselves, past the portal. */
const AI_PACKAGE = /^(openai|ai|ollama|cohere-ai|groq-sdk|replicate|langchain|llamaindex|together-ai|@(ai-sdk|anthropic-ai|azure-rest\/ai|azure\/openai|google\/gen|google-ai|huggingface|langchain|llamaindex|mistralai|openai|openrouter).*)$/
/** An AI service's address, or a setting of one. */
const AI_BY_HAND = /api\.openai\.com|openai\.azure\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|openrouter\.ai|api\.(deepseek|mistral|groq|x)\.|\/chat\/completions|\/v1\/(responses|messages|embeddings|images|audio)|\/api\/ai\/v1|\benv\.(AI|OPENAI|ANTHROPIC|GEMINI)_\w+/
/** The functions of lib/ai.ts that ask the AI. A new one there needs its name here. */
const ASKS_AI = /import\s*\{[^}]*\b(streamChat|chatJson)\b[^}]*\}\s*from\s*['"][^'"]*\/ai['"]/

/** The browser's storage that has room for a user's work. */
const KEEPS_WORK = /\bindexedDB\b/
/** Where the portal keeps the work of a user for an app. */
const KEEPS_AT_365 = /api\/store\//

const SECRET = /\bsk-[A-Za-z0-9_-]{24,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bAKIA[A-Z0-9]{16}\b|AccountKey=[A-Za-z0-9+/=]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|userPWD="[A-Za-z0-9]{50,}"/
const SECRET_FOR_ALL = /NEXT_PUBLIC_(\w+_)?(KEY|SECRET|TOKEN|PASSWORD)\b/
/** A line of .env.example that gives a secret a value, or an address with a password in it. */
const SECRET_SET = /^#?\s*(\w+_)?(KEY|SECRET|TOKEN|PASSWORD)=[ \t]*\S|:\/\/[^\s/:@]+:[^\s/@]+@/m

describe.skipIf(!hasGit)('AI goes through lib/ai.ts, and so through the portal, where it is counted', () => {
  it('no package of an AI provider is installed', () => {
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((name) => AI_PACKAGE.test(name))).toEqual([])
  })

  it('no other file names an AI service or reads its settings', () => {
    expect(pathsWith(AI_BY_HAND, codeButAi)).toEqual([])
  })

  it('"usesAi" in 365.json is true exactly when the app asks the AI: the portal refuses the calls of an app that says no', () => {
    // lib/ai-route.ts asks only for a route of the app, and that one is found by itself.
    const askers = pathsWith(ASKS_AI, codeButAi).filter((path) => path !== 'lib/ai-route.ts')
    expect(manifest.usesAi, `files that ask the AI: ${askers.join(', ') || 'none'}. Correct "usesAi", not this test`).toBe(askers.length > 0)
  })
})

describe.skipIf(!hasGit)('work stays through lib/kept-work.ts, which waits until the user wants it', () => {
  it('no other file opens the browser\'s storage for it', () => {
    expect(pathsWith(KEEPS_WORK, code.filter(({ path }) => path !== 'lib/browser-shelf.ts'))).toEqual([])
  })

  it('no other file than lib/portal-shelf.ts calls the portal\'s store', () => {
    expect(pathsWith(KEEPS_AT_365, code.filter(({ path }) => path !== 'lib/portal-shelf.ts'))).toEqual([])
  })
})

describe.skipIf(!hasGit)('secrets stay out of git and out of the browser', () => {
  it('git ignores what holds secrets, and .env.example is the only .env file that it keeps', () => {
    const secret = ['.env', '.env.local', '.env.production', 'sub/.env.local', 'server.pem', 'server.key', 'app.PublishSettings']
    expect(git('check-ignore', '--no-index', ...secret)).toEqual(secret)
    expect(files.map(({ path }) => path).filter((p) => /(^|\/)\.env/.test(p))).toEqual(['.env.example'])
  })

  it('.env.example gives no secret a value', () => {
    expect(read('.env.example').text).not.toMatch(SECRET_SET)
  })

  it('no file holds something that looks like a key', () => {
    expect(pathsWith(SECRET, files)).toEqual([])
  })

  it('no secret has a name that Next.js sends to every browser', () => {
    expect(pathsWith(SECRET_FOR_ALL, code)).toEqual([])
  })
})

describe('packages', () => {
  it('have exact versions and one lock file, so that everybody and the host install the same', () => {
    const loose = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).filter(([, version]) => !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version))
    expect(loose).toEqual([])
    expect(files.map(({ path }) => path).filter((p) => /^(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?)$/.test(p))).toEqual([])
  })
})

describe('every coding tool reads the same rules', () => {
  it('CLAUDE.md and the Cursor rule lead to AGENTS.md', () => {
    expect(read('CLAUDE.md').text).toMatch(/^@AGENTS\.md$/m)
    expect(read('.cursor/rules/365-app.mdc').text).toMatch(/^---\n[\s\S]*\nalwaysApply: true\n---\n[\s\S]*@AGENTS\.md/)
  })
})

describe('AGENTS.md says what is there', () => {
  const { text } = read('AGENTS.md')
  /** The names in backquotes in the first column of the table that starts with `head`. */
  const firstColumn = (head: string) =>
    text.slice(text.indexOf(head)).split('\n\n')[0].split('\n').slice(2).flatMap((row) => [...row.split('|')[1].matchAll(/`([^`]+)`/g)].map(([, name]) => name))

  it('names every package, so that a new one says what it is for', () => {
    const named = firstColumn('| Package | For |')
    const installed = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(installed.filter((name) => !named.includes(name.startsWith('@types/') ? '@types/*' : name))).toEqual([])
    expect(named.filter((name) => name !== '@types/*' && !installed.includes(name))).toEqual([])
  })

  it('names only files that exist', () => {
    const named = firstColumn('| Where | What it is |')
    expect(named).toContain('lib/ai.ts')
    expect(named.filter((path) => !existsSync(join(import.meta.dirname, path)))).toEqual([])
  })
})

describe('the patterns above', () => {
  it.each([
    ['AI_PACKAGE', AI_PACKAGE, ['openai', 'ai', '@ai-sdk/openai', '@anthropic-ai/sdk', '@google/genai', '@langchain/core'], ['next', 'jose', '@types/node']],
    ['AI_BY_HAND', AI_BY_HAND, ["fetch('https://api.openai.com/v1/responses')", 'process.env.AI_API_KEY', 'process.env.OPENAI_API_KEY'], ["fetch('/api/chat')", 'const AI_LIMIT = 3']],
    ['ASKS_AI', ASKS_AI, ["import { streamChat } from '@/lib/ai'", "import { AiError, chatJson as ask } from '../lib/ai'"], ["import { getBalance } from '@/lib/ai'", '// streamChat() asks the AI']],
    ['KEEPS_WORK', KEEPS_WORK, ["window.indexedDB.open('mine')"], ['browserShelf(place)']],
    ['KEEPS_AT_365', KEEPS_AT_365, ["fetch('/api/store/v1/demo/work')", 'fetch(`${portal}/api/store/v1/${slug}`)'], ['portalShelf(place)', "fetch('/api/stores')"]],
    // In pieces, so that this file does not hold one itself.
    ['SECRET', SECRET, [`'sk-${'proj-'}${'a1B2'.repeat(8)}'`, `-----BEGIN ${'PRIVATE'} KEY-----`], ["'sk-test-key'"]],
    ['SECRET_FOR_ALL', SECRET_FOR_ALL, ['NEXT_PUBLIC_AI_KEY', 'NEXT_PUBLIC_TOKEN'], ['NEXT_PUBLIC_BASE_PATH', 'NEXT_PUBLIC_MAX_TOKENS', 'NEXT_PUBLIC_KEYBOARD']],
    ['SECRET_SET', SECRET_SET, ['AI_API_KEY=abc', '# SECRET=abc', 'DATABASE_URL=postgres://me:pass@db/x'], ['AI_API_KEY=\n\n# next', 'AI_MAX_TOKENS=800', 'AI_BASE_URL=https://api.example.com/v1']],
  ])('%s finds what it is for, and nothing else', (_, pattern, found, left) => {
    for (const text of found) expect(text).toMatch(pattern)
    for (const text of left) expect(text).not.toMatch(pattern)
  })
})
