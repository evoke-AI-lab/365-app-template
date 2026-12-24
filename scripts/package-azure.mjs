// Package the build made for the portal, for Azure App Service: .deploy/app/ and, from it, .deploy/app.zip with server.js
// at its root. Run it after `PORTAL_URL=<the portal's address> pnpm build`. App Service mounts the zip read-only and runs
// `node server.js` (README, "Put it into 365").
//
// Next.js's standalone output is copied with three changes:
//   - `.next/static` and `public` are added, which Next.js leaves to us;
//   - pnpm's symbolic links are replaced by real folders, because a mounted zip cannot be relied on to have links;
//   - every .env file is left out: Next.js copies the repository's own .env into its output.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const built = join(root, '.next/standalone')
const out = join(root, '.deploy')
const app = join(out, 'app')
const zip = join(out, 'app.zip')

const copy = (/** @type {string} */ from, /** @type {string} */ to, except = '') =>
  cpSync(from, to, { recursive: true, dereference: true, filter: (path) => path !== except && !basename(path).startsWith('.env') })

/** The packages in a `node_modules` folder: name → real folder. Links that lead nowhere are skipped. @param {string} dir */
function packagesIn(dir) {
  /** @type {Map<string, string>} */
  const found = new Map()
  const read = (/** @type {string} */ at, /** @type {string} */ prefix) => {
    for (const name of existsSync(at) ? readdirSync(at).sort() : []) {
      const path = join(at, name)
      if (name === '.pnpm' || name === '.bin' || !statSync(path, { throwIfNoEntry: false })?.isDirectory()) continue
      // `@scope` holds packages; it is not one.
      if (prefix === '' && name.startsWith('@')) read(path, `${name}/`)
      else found.set(prefix + name, realpathSync(path))
    }
  }
  read(dir, '')
  return found
}

/**
 * Copy one package, and beside it nothing: what it requires must be found further up. `seen` is what Node finds there
 * (name → real folder). Where the package was built with another version of something, that version goes inside it.
 *
 * @param {string} from
 * @param {string} to
 * @param {Map<string, string>} seen
 */
function place(from, to, seen) {
  copy(from, to)
  const neighbours = packagesIn(from.slice(0, from.lastIndexOf(`${sep}node_modules${sep}`) + `${sep}node_modules`.length))
  const own = [...neighbours].filter(([name, dir]) => dir !== from && seen.get(name) !== dir)
  const inside = new Map([...seen, ...own])
  for (const [name, dir] of own) place(dir, join(to, 'node_modules', name), inside)
}

rmSync(out, { recursive: true, force: true }) // a failure below must not leave an older package behind

// A standalone build would serve everyone as the local user: only a build that lives under the slug is packaged.
const { slug } = JSON.parse(readFileSync(join(root, '365.json'), 'utf8'))
const routes = join(root, '.next/routes-manifest.json')
const basePath = existsSync(routes) ? JSON.parse(readFileSync(routes, 'utf8')).basePath : undefined
if (!existsSync(join(built, 'server.js')) || basePath !== `/${slug}`) {
  console.error("There is no build for the portal. Run `PORTAL_URL=<the portal's address> pnpm build` first.")
  process.exit(1)
}

// Everything at the top of node_modules, as npm would lay it out: first what the app itself requires.
const modules = join(built, 'node_modules')
const top = packagesIn(modules)
const store = join(modules, '.pnpm')
for (const id of existsSync(store) ? readdirSync(store).sort() : []) {
  for (const [name, dir] of packagesIn(join(store, id, 'node_modules'))) if (!top.has(name)) top.set(name, dir)
}

mkdirSync(app, { recursive: true })
// Turbopack reaches a package outside its bundles through a link of its own, under another name.
const aliases = join(built, '.next/node_modules')
for (const name of readdirSync(built)) if (name !== 'node_modules') copy(join(built, name), join(app, name), aliases)
for (const [name, dir] of top) place(dir, join(app, 'node_modules', name), top)
for (const [name, dir] of packagesIn(aliases)) place(dir, join(app, '.next/node_modules', name), top)
copy(join(root, '.next/static'), join(app, '.next/static'))
if (existsSync(join(root, 'public'))) copy(join(root, 'public'), join(app, 'public'))
const { name, version, type } = JSON.parse(readFileSync(join(built, 'package.json'), 'utf8'))
const pkg = { name, version, private: true, type, scripts: { start: 'node server.js' }, engines: { node: '>=24' } }
writeFileSync(join(app, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)

// -X leaves out extra file attributes (owner ids, macOS metadata).
execFileSync('zip', ['-q', '-r', '-X', zip, '.'], { cwd: app, stdio: 'inherit' })
console.log(`Packaged .deploy/app.zip (${(statSync(zip).size / 1024 / 1024).toFixed(1)} MB) for /${slug}, to be started with \`node server.js\`.`)
