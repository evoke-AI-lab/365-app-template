// Set up, once for an app, what `.github/workflows/deploy.yml` needs: its web app on Azure App Service and the settings of
// its repository on GitHub (README, "Put it into 365"). Run it in the app's folder:
//
//   pnpm setup:deploy --app <web app> --group <resource group> --plan <App Service plan> --portal <https://portal>
//
// As it stands it only reads, and says what it would change; `--apply` makes the changes. What is right already is left
// alone, so it can be run again at any time. It works as the person who is signed in to `az` and to `gh`, and has no key
// of its own.
//
// The publish profile is a password for the web app. It goes from `az` to `gh secret set` through this process's memory
// and that program's standard input: never into an argument, a file, or a line that is printed.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs as parse } from 'node:util'

/** @typedef {import('./setup-deploy.d.mts').Options} Options */
/** @typedef {import('./setup-deploy.d.mts').Step} Step */
/** @typedef {import('./setup-deploy.d.mts').Tools} Tools */

const USAGE = `Usage, in the app's folder:
  pnpm setup:deploy --app <web app> --group <resource group> --portal <https://portal> [--plan <App Service plan>] [--apply]

  --app         the web app's name on Azure App Service
  --group       its resource group
  --plan        the App Service plan to create it in (a name in that group, or the plan's id); needed only to create it
  --portal      the portal's address: https:// and a host name, with nothing after it
  --repo        the repository on GitHub as owner/name (default: the one of this folder)
  --only        azure or github: do only that half
  --new-secret  store the publish profile again, although the secret is there
  --apply       make the changes; without it everything is only read`

const RUNTIME = 'NODE|24-lts'
const START = 'HOSTNAME=0.0.0.0 node server.js'
const SECRET = 'AZURE_WEBAPP_PUBLISH_PROFILE'
const CONFIG = 'runtime, start command and transport'
const SETTINGS = 'app settings'
const CREDENTIALS = 'publishing credentials'
const ALWAYS_ON = 'Always On and the health check'
const ENVIRONMENT = 'environment production, for main only'
const PROTECTION = 'protection of main'

// The rule that protects this template's own `main`: changes come by pull request with the check of ci.yml, as merge
// commits, and nobody deletes the branch or pushes over it.
const RULESET = {
  name: 'Protect main',
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
  rules: [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    {
      type: 'pull_request',
      parameters: {
        allowed_merge_methods: ['merge'], dismiss_stale_reviews_on_push: false, require_code_owner_review: false,
        require_last_push_approval: false, required_approving_review_count: 0, required_review_thread_resolution: false,
      },
    },
    { type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'build-and-test' }], strict_required_status_checks_policy: false } },
  ],
}

/** The command line. Every value ends up in a command for `az` or `gh`, so only what can be a name is let through. @param {string[]} argv */
export function parseArgs(argv) {
  let values
  try {
    ;({ values } = parse({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        app: { type: 'string' }, group: { type: 'string' }, plan: { type: 'string' }, portal: { type: 'string' }, repo: { type: 'string' },
        only: { type: 'string' }, apply: { type: 'boolean' }, 'new-secret': { type: 'boolean' },
      },
    }))
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  const { app, group, plan, portal, repo, only } = values
  const no = (/** @type {string} */ error) => ({ ok: false, error })
  if (!app || !/^[A-Za-z0-9][A-Za-z0-9-]{0,58}[A-Za-z0-9]$/.test(app)) return no('--app must be the name of a web app: letters, digits and hyphens')
  if (!group || !/^[\w.()-]{1,90}$/.test(group)) return no('--group must be the name of a resource group')
  if (plan !== undefined && !/^[\w./()-]+$/.test(plan)) return no('--plan must be the name or the id of an App Service plan')
  // The rule of deploy.yml, which builds the app with this value.
  if (!portal || !/^https:\/\/[A-Za-z0-9.-]+$/.test(portal)) return no('--portal must be https:// and a host name, with nothing after it')
  if (repo !== undefined && !/^[\w.-]+\/[\w.-]+$/.test(repo)) return no('--repo must be owner/name')
  if (only !== undefined && only !== 'azure' && only !== 'github') return no('--only must be azure or github')
  return {
    ok: true,
    options: { app, group, portal, apply: values.apply === true, newSecret: values['new-secret'] === true, ...(plan && { plan }), ...(repo && { repo }), ...(only && { only }) },
  }
}

const read = (/** @type {{ ok: boolean, out: string }} */ answer) => {
  if (!answer.ok) return undefined
  try {
    return JSON.parse(answer.out)
  } catch {
    return undefined
  }
}

/**
 * How one side reports: `say` adds a line, and `change` adds one for something that is not as it should be. Without
 * `--apply` that only names it; with it, the commands run until one fails. `change` answers whether it is, or would be,
 * done.
 * @param {Options} o @param {Step[]} steps @param {Step['side']} side
 */
function reporter(o, steps, side) {
  const say = (/** @type {string} */ what, /** @type {Step['state']} */ state, /** @type {string} */ note = '') => {
    steps.push({ side, what, state, ...(note && { note }) })
  }
  const change = (/** @type {string} */ what, /** @type {string} */ note, /** @type {string} */ refused, /** @type {(() => { ok: boolean })[]} */ ...commands) => {
    if (!o.apply) return say(what, 'change', note), true
    const done = commands.every((command) => command().ok)
    say(what, done ? 'done' : 'failed', done ? note : refused)
    return done
  }
  return { say, change }
}

/**
 * The web app. Answers whether there is one to take a publish profile from: `usable`, `coming` (it would be created) or `not`.
 * @param {Options} o @param {Tools} tools @param {Step[]} steps
 */
async function azure(o, tools, steps) {
  const { say, change } = reporter(o, steps, 'Azure')
  const az = (/** @type {string[]} */ ...args) => tools.run('az', args)
  const site = ['-g', o.group, '-n', o.app]
  const name = `web app ${o.app}`
  if (!az('account', 'show', '-o', 'none').ok) return say('Azure', 'failed', 'cannot be asked: install the Azure CLI and run `az login`'), 'not'

  // Listing tells a web app that is not there from one that cannot be read.
  const find = () => read(az('webapp', 'list', '-g', o.group, '--query', `[?name=='${o.app}'].{host:defaultHostName, kind:kind, httpsOnly:httpsOnly}`, '-o', 'json'))
  let found = find()
  if (!Array.isArray(found)) return say(name, 'failed', `cannot list the web apps of resource group ${o.group}`), 'not'
  if (found.length === 0) {
    if (!o.plan) return say(name, 'failed', 'is not there: give --plan, the App Service plan to create it in'), 'not'
    if (!o.apply) {
      say(name, 'change', `to be created in ${o.plan}`)
      for (const what of [CONFIG, SETTINGS, CREDENTIALS]) say(what, 'change', 'with the new web app')
      say(ALWAYS_ON, 'skipped', 'after the first deployment')
      return 'coming'
    }
    if (!az('webapp', 'create', '-g', o.group, '-p', o.plan, '-n', o.app, '--runtime', 'NODE:24-lts', '--https-only', 'true', '-o', 'none').ok) {
      return say(name, 'failed', `Azure did not create it in ${o.plan}`), 'not'
    }
    found = find()
    if (!Array.isArray(found) || found.length === 0) return say(name, 'failed', 'was created, but cannot be read back: run this again'), 'not'
    say(name, 'done', `created in ${o.plan}`)
  } else if (!String(found[0].kind).includes('linux')) {
    return say(name, 'failed', 'is not a Linux web app, and this app is started there with `node server.js`'), 'not'
  } else {
    say(name, 'ok')
  }
  const { host, httpsOnly } = found[0]

  const config = read(az('webapp', 'config', 'show', ...site, '--query', '{runtime:linuxFxVersion, startup:appCommandLine, alwaysOn:alwaysOn, health:healthCheckPath, http20:http20Enabled, tls:minTlsVersion, ftps:ftpsState}', '-o', 'json'))
  if (!config) {
    say(CONFIG, 'failed', 'cannot read the configuration')
  } else {
    /** @type {string[]} */ const names = []
    /** @type {string[]} */ const flags = []
    const want = (/** @type {boolean} */ right, /** @type {string} */ what, /** @type {string[]} */ ...flag) => right || (names.push(what), flags.push(...flag))
    want(String(config.runtime).toLowerCase() === RUNTIME.toLowerCase(), 'Node 24', '--linux-fx-version', RUNTIME)
    want(config.startup === START, 'the start command', '--startup-file', START)
    want(config.http20 === true, 'HTTP/2', '--http20-enabled', 'true')
    // A stricter setting than ours is kept.
    want(Number(config.tls) >= 1.2, 'TLS 1.2 or newer', '--min-tls-version', '1.2')
    want(config.ftps === 'Disabled', 'no FTP', '--ftps-state', 'Disabled')
    want(httpsOnly === true, 'HTTPS only')
    if (names.length === 0) say(CONFIG, 'ok')
    else {
      change(
        CONFIG, names.join(', '), 'Azure did not take the configuration',
        ...(flags.length ? [() => az('webapp', 'config', 'set', ...site, ...flags, '-o', 'none')] : []),
        ...(httpsOnly === true ? [] : [() => az('webapp', 'update', ...site, '--https-only', 'true', '-o', 'none')]),
      )
    }
  }

  // Only our three settings are asked for: the others may hold keys, and are none of this script's business.
  const wanted = { PORTAL_URL: o.portal, WEBSITE_RUN_FROM_PACKAGE: '1', SCM_DO_BUILD_DURING_DEPLOYMENT: 'false' }
  const ours = `[?${Object.keys(wanted).map((key) => `name=='${key}'`).join(' || ')}].{name:name, value:value}`
  const settings = read(az('webapp', 'config', 'appsettings', 'list', ...site, '--query', ours, '-o', 'json'))
  if (!Array.isArray(settings)) {
    say(SETTINGS, 'failed', 'cannot read the app settings')
  } else {
    const now = new Map(settings.map((setting) => [setting.name, setting.value]))
    const missing = Object.entries(wanted).filter(([key, value]) => now.get(key) !== value)
    if (missing.length === 0) say(SETTINGS, 'ok')
    else {
      // `-o none`: without it this command prints every setting of the web app.
      change(SETTINGS, missing.map(([key]) => key).join(', '), 'Azure did not take the settings', () =>
        az('webapp', 'config', 'appsettings', 'set', ...site, '--settings', ...missing.map(([key, value]) => `${key}=${value}`), '-o', 'none'),
      )
    }
  }

  // The publish profile signs in with a user name and a password ("basic auth"), which a web app can refuse.
  const policy = ['-g', o.group, '--namespace', 'Microsoft.Web', '--resource-type', 'basicPublishingCredentialsPolicies', '--parent', `sites/${o.app}`]
  const allowed = (/** @type {string} */ which) => az('resource', 'show', ...policy, '-n', which, '--query', 'properties.allow', '-o', 'tsv')
  const allow = (/** @type {string} */ which, /** @type {boolean} */ value) => () => az('resource', 'update', ...policy, '-n', which, '--set', `properties.allow=${value}`, '-o', 'none')
  const [scm, ftp] = [allowed('scm'), allowed('ftp')]
  if (!scm.ok || !ftp.ok) {
    say(CREDENTIALS, 'failed', 'cannot read whether the web app accepts them')
  } else {
    const todo = [...(scm.out.trim() === 'true' ? [] : [{ note: 'accepted for deployment', run: allow('scm', true) }]), ...(ftp.out.trim() === 'false' ? [] : [{ note: 'refused for FTP', run: allow('ftp', false) }])]
    if (todo.length === 0) say(CREDENTIALS, 'ok')
    else change(CREDENTIALS, todo.map((each) => each.note).join(', '), 'Azure did not take the change', ...todo.map((each) => each.run))
  }

  // Before there is code, Always On and a health check would only make App Service start an empty site again and again.
  const health = `/${o.slug}/api/health`
  if (!config) say(ALWAYS_ON, 'skipped', 'the configuration cannot be read')
  else if (!(await tools.healthy(`https://${host}${health}`, o.slug))) say(ALWAYS_ON, 'skipped', `https://${host}${health} does not answer yet: run this again after the first deployment`)
  else if (config.alwaysOn === true && config.health === health) say(ALWAYS_ON, 'ok')
  else {
    change(ALWAYS_ON, `Always On, and the health check path ${health}`, 'Azure did not take the change (Always On needs a Basic plan or larger)', () =>
      az('webapp', 'config', 'set', ...site, '--always-on', 'true', '--generic-configurations', JSON.stringify({ healthCheckPath: health }), '-o', 'none'),
    )
  }
  return 'usable'
}

/**
 * The repository: the two variables, the environment that only `main` may use, the secret in it, and the protection of `main`.
 * @param {Options} o @param {Tools} tools @param {Step[]} steps @param {'usable' | 'coming' | 'not' | 'unknown'} site
 */
function github(o, tools, steps, site) {
  const { say, change } = reporter(o, steps, 'GitHub')
  const gh = (/** @type {string[]} */ args, /** @type {string | undefined} */ input = undefined) => tools.run('gh', args, input)
  const get = (/** @type {string} */ path) => read(gh(['api', `repos/${o.repo}${path}`]))
  const send = (/** @type {string} */ method, /** @type {string} */ path, /** @type {unknown} */ body) => () => gh(['api', '-X', method, `repos/${o.repo}${path}`, '--input', '-'], JSON.stringify(body))

  const repository = read(gh(['repo', 'view', o.repo, '--json', 'viewerPermission,defaultBranchRef']))
  if (!repository) return say(`repository ${o.repo}`, 'failed', 'cannot be read: install the GitHub CLI and run `gh auth login`, or check the name')
  const branch = repository.defaultBranchRef?.name
  if (branch !== 'main') return say(`repository ${o.repo}`, 'failed', `its default branch is ${branch || 'not there'}, and deploy.yml deploys main`)
  const access = String(repository.viewerPermission)
  say(`your access to ${o.repo}`, 'ok', access === 'ADMIN' ? access : `${access}: GitHub may keep the environment and the protection of main for an admin`)

  const variables = read(gh(['variable', 'list', '-R', o.repo, '--json', 'name,value']))
  for (const [key, value] of [['AZURE_WEBAPP_NAME', o.app], ['PORTAL_URL', o.portal]]) {
    if (!Array.isArray(variables)) say(`variable ${key}`, 'failed', 'cannot read the variables')
    else if (variables.find((variable) => variable.name === key)?.value === value) say(`variable ${key}`, 'ok', value)
    else change(`variable ${key}`, value, 'GitHub did not store it', () => gh(['variable', 'set', key, '-R', o.repo, '--body', value]))
  }

  // The secret belongs in an environment that only `main` may use. In the repository, or in an environment that is open
  // to more, a workflow on any branch could read it and deploy code that nobody has reviewed.
  let closed = false
  let existed = false
  const environments = get('/environments?per_page=100')?.environments
  if (!Array.isArray(environments)) {
    say(ENVIRONMENT, 'failed', 'cannot read the environments')
  } else {
    const environment = environments.find((each) => each.name === 'production')
    existed = Boolean(environment)
    const chosen = environment?.deployment_branch_policy?.custom_branch_policies === true
    const branches = chosen ? get('/environments/production/deployment-branch-policies?per_page=100')?.branch_policies : []
    const others = Array.isArray(branches) ? branches.map((each) => String(each.name)).filter((each) => each !== 'main') : []
    if (!Array.isArray(branches)) say(ENVIRONMENT, 'failed', 'cannot read which branches may use it')
    // Never taken away here: somebody chose them.
    else if (others.length > 0) say(ENVIRONMENT, 'failed', `may also be used by ${others.join(', ')}: take that away on GitHub (Settings, Environments), then run this again`)
    else if (chosen && branches.length === 1) (say(ENVIRONMENT, 'ok'), (closed = true))
    else {
      closed = change(
        ENVIRONMENT, existed ? 'to be closed to every branch but main' : 'to be created', 'GitHub refused it',
        ...(chosen ? [] : [send('PUT', '/environments/production', { deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } })]),
        send('POST', '/environments/production/deployment-branch-policies', { name: 'main', type: 'branch' }),
      )
    }
  }

  const secret = `secret ${SECRET}`
  if (!closed) say(secret, 'skipped', 'needs the environment')
  else if (site === 'not') say(secret, 'skipped', 'needs the web app')
  else {
    const names = existed || o.apply ? read(gh(['secret', 'list', '--env', 'production', '-R', o.repo, '--json', 'name'])) : []
    if (!Array.isArray(names)) say(secret, 'failed', 'cannot read which secrets the environment has')
    else if (names.some((each) => each.name === SECRET) && !o.newSecret) say(secret, 'ok', 'is there; nobody can read its value, and --new-secret stores it again')
    else if (!o.apply) say(secret, 'change', "the web app's publish profile")
    else {
      const profile = tools.run('az', ['webapp', 'deployment', 'list-publishing-profiles', '-g', o.group, '-n', o.app, '--xml'])
      if (!profile.ok || !profile.out.includes('<publishData')) say(secret, 'failed', 'cannot read the publish profile: is the web app there, and `az` signed in?')
      else if (gh(['secret', 'set', SECRET, '--env', 'production', '-R', o.repo], profile.out).ok) say(secret, 'done', "the web app's publish profile")
      else say(secret, 'failed', 'GitHub did not store it')
    }
  }

  const rules = get('/rules/branches/main')
  const main = get('/branches/main')
  if (!Array.isArray(rules) || !main) say(PROTECTION, 'failed', 'cannot read the rules of main')
  else if (main.protected === true || rules.some((rule) => rule.type === 'pull_request')) say(PROTECTION, 'ok')
  else {
    change(
      PROTECTION, 'a rule "Protect main": changes by pull request with the check build-and-test, merge commits only, no force push',
      'GitHub refused the rule: it takes an admin, and a private repository may need a paid plan', send('POST', '/rulesets', RULESET),
    )
  }
}

/** Do it, or without `apply` only look. @param {Options} options @param {Tools} tools @returns {Promise<Step[]>} */
export async function setup(options, tools) {
  /** @type {Step[]} */ const steps = []
  const site = options.only === 'github' ? 'unknown' : await azure(options, tools, steps)
  if (options.only !== 'azure') github(options, tools, steps, site)
  return steps
}

/** What a person reads afterwards. @param {Options} o @param {Step[]} steps */
export function report(o, steps) {
  const lines = [`/${o.slug} under ${o.portal}: web app ${o.app} in resource group ${o.group}${o.repo ? `, repository ${o.repo}` : ''}`, '']
  for (const side of ['Azure', 'GitHub']) {
    const mine = steps.filter((step) => step.side === side)
    if (mine.length === 0) continue
    lines.push(side, ...mine.map((step) => `  ${step.state.padEnd(8)}${step.what}${step.note ? `: ${step.note}` : ''}`))
  }
  const count = (/** @type {Step['state']} */ state) => steps.filter((step) => step.state === state).length
  const things = (/** @type {number} */ n) => `${n} ${n === 1 ? 'thing' : 'things'}`
  const failed = count('failed')
  lines.push('')
  if (o.apply) lines.push([count('done') ? `${things(count('done'))} changed.` : 'Nothing needed changing.', ...(failed ? [`${failed} could not be done: see "failed" above.`] : [])].join(' '))
  else {
    lines.push(['Nothing was changed.', ...(count('change') ? [`${things(count('change'))} would change: run it again with --apply.`] : failed ? [] : ['Everything is as it should be.']), ...(failed ? [`${failed} could not be checked: see "failed" above.`] : [])].join(' '))
  }
  lines.push('Left to people: reviewing and merging into main (that deploys), making the repository public, and registering the app in the portal.')
  return lines.join('\n')
}

/** Run `az` or `gh` without a shell. What they complain about goes straight to the terminal; what they answer comes back. */
function run(/** @type {string} */ command, /** @type {string[]} */ args, /** @type {string | undefined} */ input = undefined) {
  const result = spawnSync(command, args, { input, encoding: 'utf8', stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024 })
  return { ok: result.status === 0, out: result.stdout ?? '' }
}

/** Whether the app answers its health check: 200 and exactly its own slug (README, "Put it into 365"). */
async function healthy(/** @type {string} */ url, /** @type {string} */ slug) {
  try {
    const answer = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) })
    const body = answer.status === 200 ? await answer.json() : null
    return body?.ok === true && body?.slug === slug
  } catch {
    return false
  }
}

async function main() {
  const stop = (/** @type {string} */ message) => {
    console.error(`${message}\n\n${USAGE}`)
    process.exitCode = 2
  }
  if (process.argv.includes('--help')) return console.log(USAGE)
  const parsed = parseArgs(process.argv.slice(2))
  if (!parsed.ok) return stop(parsed.error)
  let slug
  try {
    ;({ slug } = JSON.parse(readFileSync(join(process.cwd(), '365.json'), 'utf8')))
  } catch {}
  if (typeof slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug)) return stop("Run this in the app's folder: it reads the slug from 365.json.")
  let { repo } = parsed.options
  if (!repo && parsed.options.only !== 'azure') {
    repo = read(run('gh', ['repo', 'view', '--json', 'nameWithOwner']))?.nameWithOwner
    if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return stop('Cannot tell which repository this folder belongs to: give --repo owner/name.')
  }
  const options = { ...parsed.options, repo: repo ?? '', slug }
  const steps = await setup(options, { run, healthy })
  console.log(report(options, steps))
  if (steps.some((step) => step.state === 'failed')) process.exitCode = 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
