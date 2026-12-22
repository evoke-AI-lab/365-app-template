// `pnpm start`: Next.js's standalone server does not copy static files itself, so do that, then run it.
import { spawn } from 'node:child_process'
import { cpSync, existsSync } from 'node:fs'
import { constants } from 'node:os'

if (!existsSync('.next/standalone/server.js')) {
  console.error('No build found. Run `pnpm build` first.')
  process.exit(1)
}
if (existsSync('public')) cpSync('public', '.next/standalone/public', { recursive: true })
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true })

const env = { ...process.env, PORT: process.env.PORT ?? '3651', HOSTNAME: process.env.HOST ?? 'localhost' }
const server = spawn(process.execPath, ['.next/standalone/server.js'], { env, stdio: 'inherit' })
// Success only for a normal exit or the stop signal passed on from here; a server killed by anything else (out of
// memory, a crash) exits non-zero, 128 + the signal number as a shell reports it, so a supervisor can see the failure.
let forwarded
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { forwarded = signal; server.kill(signal) })
server.on('exit', (code, signal) => process.exit(code ?? (signal === forwarded ? 0 : 128 + (constants.signals[signal] ?? 0))))
