import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { parseArgs, report, setup, type Options, type Step } from './setup-deploy.mjs'

const PROFILE = '<publishData><publishProfile userPWD="s3cret-PUBLISH-profile" /></publishData>'
const OPTIONS: Options = {
  app: 'school-demo', group: 'school-apps', plan: 'school-pool', portal: 'https://portal.example.org',
  repo: 'someone/demo', slug: 'demo', apply: false, newSecret: false,
}
const HEALTH = '/demo/api/health'

type Call = { command: string; args: string[]; input?: string }
const text = (call: Call) => `${call.command} ${call.args.join(' ')}`
/** What `az webapp create` leaves behind. */
const freshSite = () => ({
  kind: 'app,linux', httpsOnly: true, runtime: 'NODE|24-lts', startup: '', alwaysOn: false, health: null as string | null,
  http20: false, tls: '1.2', ftps: 'FtpsOnly', settings: {} as Record<string, string>, scm: false, ftp: true,
})

/** A stand-in for Azure and GitHub: `az` and `gh` as the script calls them, answering from this state and changing it. */
function world() {
  const azure = { signedIn: true, site: null as ReturnType<typeof freshSite> | null, healthy: false }
  const github = {
    permission: 'ADMIN', branch: 'main', variables: {} as Record<string, string>,
    environment: null as { policy: unknown; branches: string[]; secrets: Record<string, string> } | null,
    classicProtection: false, rulesets: [] as { rules: { type: string }[] }[], refuses: [] as string[],
  }
  const calls: Call[] = []
  const yes = (value: unknown = '') => ({ ok: true, out: typeof value === 'string' ? value : JSON.stringify(value) })
  const no = { ok: false, out: '' }

  function az(args: string[]) {
    const a = args.join(' ')
    const flag = (name: string) => args[args.indexOf(name) + 1]
    if (a.startsWith('account show')) return azure.signedIn ? yes() : no
    if (a.startsWith('webapp list')) {
      return yes(azure.site ? [{ host: 'school-demo.azurewebsites.net', kind: azure.site.kind, httpsOnly: azure.site.httpsOnly }] : [])
    }
    if (a.startsWith('webapp create')) return (azure.site = freshSite()), yes()
    const site = azure.site
    if (!site) return no
    if (a.startsWith('webapp update')) return (site.httpsOnly = flag('--https-only') === 'true'), yes()
    if (a.startsWith('webapp config show')) {
      const { runtime, startup, alwaysOn, health, http20, tls, ftps } = site
      return yes({ runtime, startup, alwaysOn, health, http20, tls, ftps })
    }
    // As Azure does: only the settings that the query names.
    if (a.startsWith('webapp config appsettings list')) {
      return yes(Object.entries(site.settings).filter(([name]) => flag('--query').includes(`'${name}'`)).map(([name, value]) => ({ name, value })))
    }
    if (a.startsWith('webapp config appsettings set')) {
      for (const pair of args.slice(args.indexOf('--settings') + 1)) {
        if (pair.startsWith('-')) break
        site.settings[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1)
      }
      return yes()
    }
    if (a.startsWith('webapp config set')) {
      if (args.includes('--linux-fx-version')) site.runtime = flag('--linux-fx-version')
      if (args.includes('--startup-file')) site.startup = flag('--startup-file')
      if (args.includes('--http20-enabled')) site.http20 = flag('--http20-enabled') === 'true'
      if (args.includes('--min-tls-version')) site.tls = flag('--min-tls-version')
      if (args.includes('--ftps-state')) site.ftps = flag('--ftps-state')
      if (args.includes('--always-on')) site.alwaysOn = flag('--always-on') === 'true'
      if (args.includes('--generic-configurations')) site.health = JSON.parse(flag('--generic-configurations')).healthCheckPath
      return yes()
    }
    if (a.startsWith('resource show')) return yes(`${flag('-n') === 'scm' ? site.scm : site.ftp}\n`)
    if (a.startsWith('resource update')) {
      const allow = flag('--set') === 'properties.allow=true'
      if (flag('-n') === 'scm') site.scm = allow
      else site.ftp = allow
      return yes()
    }
    if (a.startsWith('webapp deployment list-publishing-profiles')) return yes(PROFILE)
    throw new Error(`The stand-in does not know: az ${a}`)
  }

  function gh(args: string[], input?: string) {
    const a = args.join(' ')
    const flag = (name: string) => args[args.indexOf(name) + 1]
    const refused = (what: string) => github.refuses.includes(what)
    if (a.startsWith('repo view')) return yes({ viewerPermission: github.permission, defaultBranchRef: { name: github.branch } })
    if (a.startsWith('variable list')) return yes(Object.entries(github.variables).map(([name, value]) => ({ name, value })))
    if (a.startsWith('variable set')) return (github.variables[args[2]] = flag('--body')), yes()
    if (a.startsWith('secret list')) return github.environment ? yes(Object.keys(github.environment.secrets).map((name) => ({ name }))) : no
    if (a.startsWith('secret set')) {
      if (!github.environment) return no
      return (github.environment.secrets[args[2]] = input ?? ''), yes()
    }
    if (args[0] !== 'api') throw new Error(`The stand-in does not know: gh ${a}`)
    const method = args.includes('-X') ? flag('-X') : 'GET'
    const path = args.find((arg) => arg.startsWith('repos/')) ?? ''
    const at = (end: string) => path === `repos/someone/demo${end}`
    const body = input === undefined ? undefined : JSON.parse(input)
    if (method === 'GET' && at('/environments?per_page=100')) {
      return yes({ environments: github.environment ? [{ name: 'production', deployment_branch_policy: github.environment.policy }] : [] })
    }
    if (method === 'PUT' && at('/environments/production')) {
      if (refused('environment')) return no
      github.environment = { branches: [], secrets: {}, ...github.environment, policy: body.deployment_branch_policy }
      return yes({})
    }
    if (method === 'GET' && at('/environments/production/deployment-branch-policies?per_page=100')) {
      return yes({ branch_policies: (github.environment?.branches ?? []).map((name) => ({ name })) })
    }
    if (method === 'POST' && at('/environments/production/deployment-branch-policies')) return github.environment?.branches.push(body.name), yes({})
    if (method === 'GET' && at('/rules/branches/main')) return yes(github.rulesets.flatMap((set) => set.rules))
    if (method === 'GET' && at('/branches/main')) return yes({ name: 'main', protected: github.classicProtection })
    if (method === 'POST' && at('/rulesets')) return refused('ruleset') ? no : (github.rulesets.push(body), yes({}))
    throw new Error(`The stand-in does not know: gh ${a}`)
  }

  const tools = {
    run(command: 'az' | 'gh', args: string[], input?: string) {
      calls.push({ command, args, input })
      return command === 'az' ? az(args) : gh(args, input)
    },
    healthy: async (url: string, slug: string) => azure.healthy && url === `https://school-demo.azurewebsites.net${HEALTH}` && slug === 'demo',
  }
  /** The calls that change something, or that read the publish profile. Everything else only reads. */
  const changes = () => calls.filter((call) => / (create|update|set|list-publishing-profiles)( |$)| -X /.test(text(call))).map(text)
  return { azure, github, calls, changes, tools }
}

const states = (steps: Step[]) => Object.fromEntries(steps.map((step) => [step.what, step.state]))
const run = (w: ReturnType<typeof world>, options: Partial<Options> = {}) => setup({ ...OPTIONS, ...options }, w.tools)

describe('setup-deploy: what it does', () => {
  it('changes nothing without --apply, and says what it would change', async () => {
    const w = world()
    const steps = await run(w)
    expect(w.changes()).toEqual([])
    expect(w.azure.site).toBeNull()
    expect(states(steps)).toEqual({
      'web app school-demo': 'change', 'runtime, start command and transport': 'change', 'app settings': 'change',
      'publishing credentials': 'change', 'Always On and the health check': 'skipped',
      'your access to someone/demo': 'ok', 'variable AZURE_WEBAPP_NAME': 'change', 'variable PORTAL_URL': 'change',
      'environment production, for main only': 'change', 'secret AZURE_WEBAPP_PUBLISH_PROFILE': 'change', 'protection of main': 'change',
    })
  })

  it('sets up a new app with --apply: the web app, its settings, and the repository', async () => {
    const w = world()
    const steps = await run(w, { apply: true })
    expect(steps.filter((step) => step.state === 'failed')).toEqual([])
    expect(w.calls.map(text)).toContain('az webapp create -g school-apps -p school-pool -n school-demo --runtime NODE:24-lts --https-only true -o none')
    expect(w.azure.site).toEqual({
      ...freshSite(), startup: 'HOSTNAME=0.0.0.0 node server.js', http20: true, ftps: 'Disabled', scm: true, ftp: false,
      settings: { PORTAL_URL: 'https://portal.example.org', WEBSITE_RUN_FROM_PACKAGE: '1', SCM_DO_BUILD_DURING_DEPLOYMENT: 'false' },
    })
    expect(w.github.variables).toEqual({ AZURE_WEBAPP_NAME: 'school-demo', PORTAL_URL: 'https://portal.example.org' })
    expect(w.github.environment).toEqual({
      policy: { protected_branches: false, custom_branch_policies: true }, branches: ['main'], secrets: { AZURE_WEBAPP_PUBLISH_PROFILE: PROFILE },
    })
    expect(w.github.rulesets).toHaveLength(1)
    expect(w.github.rulesets[0]).toMatchObject({ name: 'Protect main', target: 'branch', enforcement: 'active', conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } } })
    expect(w.github.rulesets[0].rules.map((rule) => rule.type)).toEqual(['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks'])
  })

  it('changes nothing the second time', async () => {
    const w = world()
    await run(w, { apply: true })
    w.calls.length = 0
    const steps = await run(w, { apply: true })
    expect(w.changes()).toEqual([])
    expect(steps.map((step) => step.state).filter((state) => state !== 'ok')).toEqual(['skipped'])
  })

  it('hands the publish profile to `gh secret set` on standard input, and nowhere else', async () => {
    const w = world()
    const steps = await run(w, { apply: true })
    const withIt = w.calls.filter((call) => call.input?.includes('s3cret'))
    expect(withIt.map(text)).toEqual(['gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --env production -R someone/demo'])
    expect(JSON.stringify(w.calls.map((call) => call.args))).not.toContain('s3cret')
    expect(JSON.stringify(steps) + report({ ...OPTIONS, apply: true }, steps)).not.toContain('s3cret')
  })

  it('leaves a secret that is there alone, and replaces it with --new-secret', async () => {
    const w = world()
    await run(w, { apply: true })
    w.github.environment!.secrets.AZURE_WEBAPP_PUBLISH_PROFILE = 'the old one'
    expect(states(await run(w, { apply: true }))['secret AZURE_WEBAPP_PUBLISH_PROFILE']).toBe('ok')
    expect(w.github.environment!.secrets.AZURE_WEBAPP_PUBLISH_PROFILE).toBe('the old one')
    expect(states(await run(w, { apply: true, newSecret: true }))['secret AZURE_WEBAPP_PUBLISH_PROFILE']).toBe('done')
    expect(w.github.environment!.secrets.AZURE_WEBAPP_PUBLISH_PROFILE).toBe(PROFILE)
  })

  it('turns on Always On and the health check only once the app answers', async () => {
    const w = world()
    const before = await run(w, { apply: true })
    expect(before.find((step) => step.what === 'Always On and the health check')).toMatchObject({ state: 'skipped', note: expect.stringContaining('after the first deployment') })
    expect(w.azure.site).toMatchObject({ alwaysOn: false, health: null })
    w.azure.healthy = true
    expect(states(await run(w))['Always On and the health check']).toBe('change')
    expect(w.azure.site).toMatchObject({ alwaysOn: false, health: null })
    expect(states(await run(w, { apply: true }))['Always On and the health check']).toBe('done')
    expect(w.azure.site).toMatchObject({ alwaysOn: true, health: HEALTH })
    expect(states(await run(w, { apply: true }))['Always On and the health check']).toBe('ok')
  })

  it('asks Azure only for the three settings it sets, and keeps what is stricter or not its own', async () => {
    const w = world()
    w.azure.site = { ...freshSite(), tls: '1.3', settings: { PORTAL_URL: 'https://old.example.org', SOMEBODY_ELSES_KEY: 'do not read me' } }
    await run(w, { apply: true })
    const list = w.calls.find((call) => text(call).startsWith('az webapp config appsettings list'))!
    expect(list.args[list.args.indexOf('--query') + 1]).toBe("[?name=='PORTAL_URL' || name=='WEBSITE_RUN_FROM_PACKAGE' || name=='SCM_DO_BUILD_DURING_DEPLOYMENT'].{name:name, value:value}")
    expect(w.azure.site.tls).toBe('1.3')
    expect(w.azure.site.settings).toMatchObject({ PORTAL_URL: 'https://portal.example.org', SOMEBODY_ELSES_KEY: 'do not read me' })
    // Every command that would print settings is told to print nothing.
    for (const call of w.calls.filter((c) => / (create|update|set)( |$)/.test(text(c)) && c.command === 'az')) expect(call.args.slice(-2), text(call)).toEqual(['-o', 'none'])
  })
})

describe('setup-deploy: when something is in the way', () => {
  it('says so and goes on when GitHub refuses the environment: no secret, the rest is done', async () => {
    const w = world()
    w.github.refuses = ['environment', 'ruleset']
    w.github.permission = 'WRITE'
    const steps = await run(w, { apply: true })
    expect(states(steps)).toMatchObject({
      'variable AZURE_WEBAPP_NAME': 'done', 'variable PORTAL_URL': 'done', 'environment production, for main only': 'failed',
      'secret AZURE_WEBAPP_PUBLISH_PROFILE': 'skipped', 'protection of main': 'failed',
    })
    expect(steps.find((step) => step.what === 'your access to someone/demo')?.note).toContain('WRITE')
    expect(w.changes().join('\n')).not.toContain('list-publishing-profiles')
    expect(report({ ...OPTIONS, apply: true }, steps)).toContain('2 could not be done')
  })

  it('does not take away what another branch was given in the environment', async () => {
    const w = world()
    w.github.environment = { policy: { protected_branches: false, custom_branch_policies: true }, branches: ['main', 'release/*'], secrets: {} }
    const steps = await run(w, { apply: true })
    expect(steps.find((step) => step.what === 'environment production, for main only')).toMatchObject({ state: 'failed', note: expect.stringContaining('release/*') })
    expect(w.github.environment.branches).toEqual(['main', 'release/*'])
  })

  it('closes an environment that every branch may use', async () => {
    const w = world()
    w.github.environment = { policy: null, branches: [], secrets: {} }
    await run(w, { apply: true })
    expect(w.github.environment).toMatchObject({ policy: { protected_branches: false, custom_branch_policies: true }, branches: ['main'] })
  })

  it('leaves a main that is protected already as it is', async () => {
    for (const how of ['classic', 'ruleset']) {
      const w = world()
      if (how === 'classic') w.github.classicProtection = true
      else w.github.rulesets = [{ rules: [{ type: 'pull_request' }] }]
      expect(states(await run(w, { apply: true }))['protection of main'], how).toBe('ok')
      expect(w.calls.map(text).filter((call) => call.includes('-X POST') && call.includes('/rulesets')), how).toEqual([])
    }
  })

  it('does one half with --only, and needs a plan only to create the web app', async () => {
    const azureOnly = world()
    await run(azureOnly, { apply: true, only: 'azure' })
    expect(azureOnly.calls.filter((call) => call.command === 'gh')).toEqual([])

    const githubOnly = world()
    githubOnly.azure.site = freshSite()
    await run(githubOnly, { apply: true, only: 'github' })
    expect(githubOnly.calls.filter((call) => call.command === 'az').map(text)).toEqual(['az webapp deployment list-publishing-profiles -g school-apps -n school-demo --xml'])

    const noPlan = world()
    const steps = await run(noPlan, { apply: true, plan: undefined })
    expect(steps.find((step) => step.what === 'web app school-demo')).toMatchObject({ state: 'failed', note: expect.stringContaining('--plan') })
    expect(noPlan.azure.site).toBeNull()
    const there = world()
    there.azure.site = freshSite()
    expect(states(await run(there, { apply: true, plan: undefined }))['web app school-demo']).toBe('ok')
  })

  it('stops a half that it cannot start: not signed in, a web app that is not Linux, a default branch that is not main', async () => {
    const signedOut = world()
    signedOut.azure.signedIn = false
    expect((await run(signedOut, { apply: true, only: 'azure' })).map((step) => step.state)).toEqual(['failed'])

    const windows = world()
    windows.azure.site = { ...freshSite(), kind: 'app' }
    expect(await run(windows, { apply: true, only: 'azure' })).toEqual([expect.objectContaining({ what: 'web app school-demo', state: 'failed' })])
    expect(windows.changes()).toEqual([])

    const master = world()
    master.github.branch = 'master'
    expect((await run(master, { apply: true, only: 'github' })).map((step) => step.state)).toEqual(['failed'])
    expect(master.changes()).toEqual([])
  })
})

describe('setup-deploy: the command line', () => {
  const base = ['--app', 'school-demo', '--group', 'school-apps', '--portal', 'https://portal.example.org']

  it('reads its options', () => {
    expect(parseArgs(base)).toEqual({ ok: true, options: { app: 'school-demo', group: 'school-apps', portal: 'https://portal.example.org', apply: false, newSecret: false } })
    expect(parseArgs([...base, '--plan', 'pool', '--repo', 'someone/demo', '--only', 'azure', '--apply', '--new-secret'])).toEqual({
      ok: true,
      options: { app: 'school-demo', group: 'school-apps', plan: 'pool', portal: 'https://portal.example.org', repo: 'someone/demo', only: 'azure', apply: true, newSecret: true },
    })
  })

  it('refuses what the deploy workflow would refuse, and what could not be a name', () => {
    const errorOf = (argv: string[]) => {
      const parsed = parseArgs(argv)
      return parsed.ok ? null : parsed.error
    }
    expect(errorOf(['--group', 'g', '--portal', 'https://p.example.org'])).toContain('--app')
    for (const portal of ['http://portal.example.org', 'https://portal.example.org/', 'https://portal.example.org/x', 'portal.example.org']) {
      expect(errorOf(['--app', 'a1', '--group', 'g', '--portal', portal]), portal).toContain('--portal')
    }
    expect(errorOf(['--app', "x' || name=='y", '--group', 'g', '--portal', 'https://p.example.org'])).toContain('--app')
    expect(errorOf([...base, '--repo', 'not a repo'])).toContain('--repo')
    expect(errorOf([...base, '--only', 'both'])).toContain('--only')
    expect(errorOf([...base, '--force'])).toContain('--force')
  })

  describe('run as a program, with stand-ins for `az` and `gh` on the PATH', () => {
    const script = fileURLToPath(new URL('./setup-deploy.mjs', import.meta.url))
    let dir = ''
    afterEach(() => rmSync(dir, { recursive: true, force: true }))

    /** Two programs that write down how they were called and answer as a set-up app does, but for the secret. */
    function standIns() {
      dir = mkdtempSync(join(tmpdir(), 'setup-deploy-'))
      writeFileSync(join(dir, '365.json'), JSON.stringify({ slug: 'demo' }))
      const answers = {
        'az account show': '',
        'az webapp list': JSON.stringify([{ host: 'school-demo.invalid', kind: 'app,linux', httpsOnly: true }]),
        'az webapp config show': JSON.stringify({ runtime: 'NODE|24-lts', startup: 'HOSTNAME=0.0.0.0 node server.js', alwaysOn: false, health: null, http20: true, tls: '1.2', ftps: 'Disabled' }),
        'az webapp config appsettings list': JSON.stringify([{ name: 'PORTAL_URL', value: 'https://portal.example.org' }, { name: 'WEBSITE_RUN_FROM_PACKAGE', value: '1' }, { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' }]),
        'az resource show -g school-apps --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies --parent sites/school-demo -n scm': 'true',
        'az resource show -g school-apps --namespace Microsoft.Web --resource-type basicPublishingCredentialsPolicies --parent sites/school-demo -n ftp': 'false',
        'az webapp deployment list-publishing-profiles': PROFILE,
        'gh repo view --json nameWithOwner': JSON.stringify({ nameWithOwner: 'someone/demo' }),
        'gh repo view someone/demo': JSON.stringify({ viewerPermission: 'ADMIN', defaultBranchRef: { name: 'main' } }),
        'gh variable list': JSON.stringify([{ name: 'AZURE_WEBAPP_NAME', value: 'school-demo' }, { name: 'PORTAL_URL', value: 'https://portal.example.org' }]),
        'gh api repos/someone/demo/environments?per_page=100': JSON.stringify({ environments: [{ name: 'production', deployment_branch_policy: { protected_branches: false, custom_branch_policies: true } }] }),
        'gh api repos/someone/demo/environments/production/deployment-branch-policies?per_page=100': JSON.stringify({ branch_policies: [{ name: 'main' }] }),
        'gh secret list': '[]',
        'gh secret set': '',
        'gh api repos/someone/demo/rules/branches/main': JSON.stringify([{ type: 'pull_request' }]),
        'gh api repos/someone/demo/branches/main': JSON.stringify({ protected: false }),
      }
      const program = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const { basename, join } = require('node:path')
const line = basename(process.argv[1]) + ' ' + process.argv.slice(2).join(' ')
const stdin = process.stdin.isTTY ? '' : readFileSync(0, 'utf8')
appendFileSync(join(__dirname, 'calls.log'), JSON.stringify({ line, stdin }) + '\\n')
const answers = ${JSON.stringify(answers)}
const key = Object.keys(answers).find((start) => line.startsWith(start))
if (key === undefined) { console.error('stand-in: unknown call'); process.exit(1) }
process.stdout.write(answers[key])
`
      for (const name of ['az', 'gh']) {
        writeFileSync(join(dir, name), program)
        chmodSync(join(dir, name), 0o755)
      }
      const start = (...args: string[]) =>
        spawnSync(process.execPath, [script, '--app', 'school-demo', '--group', 'school-apps', '--portal', 'https://portal.example.org', ...args], {
          cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}` },
        })
      const calls = () => readFileSync(join(dir, 'calls.log'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { line: string; stdin: string })
      return { start, calls }
    }

    it('reads the slug and the repository by itself, changes nothing without --apply, and says what is left', () => {
      const { start, calls } = standIns()
      const result = start()
      expect(result.stderr).toBe('')
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('someone/demo')
      expect(result.stdout).toContain('/demo')
      expect(result.stdout).toMatch(/change +secret AZURE_WEBAPP_PUBLISH_PROFILE/)
      expect(result.stdout).toContain('Nothing was changed. 1 thing would change: run it again with --apply.')
      expect(calls().map((call) => call.line).filter((line) => / (set|create|update|list-publishing-profiles)( |$)| -X /.test(line))).toEqual([])
    })

    it('with --apply passes the publish profile on, and prints none of it', () => {
      const { start, calls } = standIns()
      const result = start('--apply')
      expect(result.status).toBe(0)
      expect(result.stdout + result.stderr).not.toContain('s3cret')
      expect(result.stdout).toMatch(/done +secret AZURE_WEBAPP_PUBLISH_PROFILE/)
      const set = calls().filter((call) => call.line.startsWith('gh secret set'))
      expect(set).toEqual([{ line: 'gh secret set AZURE_WEBAPP_PUBLISH_PROFILE --env production -R someone/demo', stdin: PROFILE }])
      expect(calls().filter((call) => call.line.includes('s3cret'))).toEqual([])
    })

    it('stops with a message and status 2 when an option is wrong, before anything is asked', () => {
      const { start } = standIns()
      const result = start('--only', 'both')
      expect(result.status).toBe(2)
      expect(result.stderr).toContain('--only')
      expect(result.stdout).toBe('')
    })
  })
})
