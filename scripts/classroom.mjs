// Create a new sibling app from a small allowlist. No credentials, Git commands, network or deployment.
import { readFileSync, writeFileSync, mkdirSync, realpathSync, lstatSync, readdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(dirname(dirname(fileURLToPath(import.meta.url))))
const kit = join(root, 'classroom')
const usage = 'pnpm classroom <lab|game|studio|tool> ../new-app [--slug garden-lab] [--day 032]'
const reserved = new Set(['api','apps','admin','credit','login','logout','media','static','auth','health','settings','en'])
const read = file => readFileSync(file,'utf8')
const serialise = value => JSON.stringify(value, null, 2) + '\n'
/** `text` with other words in the place of `anchor`. When the template has changed and the anchor is gone, nothing is made. */
function swap(text, anchor, words) {
  const found = typeof anchor === 'string' ? text.includes(anchor) : anchor.test(text)
  if (!found) throw Error('The template no longer has '+anchor+'. Update scripts/classroom.mjs to match it.')
  return text.replace(anchor, () => words)
}

// Deliberately do not copy the template root, even if it looks like a fresh clone.
const share = [
  '.env.example','.gitignore','.github/workflows/ci.yml','.github/workflows/deploy.yml','LICENSE','CLAUDE.md',
  'app/api/health/route.ts','app/api/health/route.test.ts','app/layout.tsx','app/layout.test.ts','components/Shell.tsx',
  'next.config.ts','next.config.test.ts','postcss.config.mjs','proxy.ts','proxy.test.ts','tsconfig.json','vitest.config.mts',
  'pnpm-lock.yaml','scripts/start.mjs','scripts/package-azure.mjs','scripts/setup-deploy.mjs',
  'scripts/setup-deploy.d.mts','scripts/setup-deploy.test.ts',
  ...['user','ai','storage','place','kept-work','browser-shelf','portal-shelf','identity','config','i18n','guide'].flatMap(n => ['lib/' + n + '.ts','lib/' + n + '.test.ts']),
]

function parse(args) {
  const [type, dest, ...flags] = args
  if (!['lab','game','studio','tool'].includes(type) || !dest || dest.startsWith('-') || flags.length % 2)
    throw Error(usage)
  const options = new Map()
  for (let i=0; i<flags.length; i+=2) {
    const flag = flags[i]
    if (!['--slug','--day'].includes(flag) || options.has(flag)) throw Error(usage)
    options.set(flag, flags[i+1])
  }
  const slug = options.get('--slug') ?? basename(dest)
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(slug) || reserved.has(slug)) throw Error('Choose a short, unregistered 365 slug.')
  const day = options.get('--day') ?? null
  if (day !== null && (!/^\d{3}$/.test(day) || +day < 1 || +day > 365)) throw Error('Use 001 through 365, or omit --day.')
  const absolute = resolve(dest)
  const target = join(realpathSync(dirname(absolute)), basename(absolute))
  if (target === root || target.startsWith(root+sep)) throw Error('Choose a new directory outside the template.')
  if (lstatSync(target,{throwIfNoEntry:false})) throw Error('The target already exists. Choose a new directory.')
  return {type, slug, day, target}
}

async function create({type,slug,day,target}) {
  const { profile } = await import('../classroom/profiles/'+type+'.mjs')
  const entries = new Map()
  function add(file,name) {
    if (!lstatSync(file).isFile() || realpathSync(file)!==file) throw Error('Only regular source files are copied.')
    entries.set(name,read(file))
  }
  for(const name of share) add(join(root,name),name)
  // Some templates include the shared AI and coding-tool rules. Keep the support and its tests.
  // The generated classroom has no model calls. Never copy the demo chat route.
  for(const name of ['rules.test.ts','.cursor/rules/365-app.mdc',
     'lib/ai-route.ts','lib/ai-route.test.ts','lib/use-answer.ts','lib/use-answer.test.ts',
     'components/AiNotice.tsx','components/AiNotice.test.ts',
     // What lets a question to the AI take files. Without AI none of it reaches a browser.
     'components/FilePicker.tsx','scripts/pdfjs.mjs']) {
    const file=join(root,name)
    if(lstatSync(file,{throwIfNoEntry:false})) add(file,name)
  }
  // As bytes: the tests there read files that Word, Excel and other programs wrote, which are no text.
  const readers=join(root,'lib/files')
  for(const item of readdirSync(readers,{recursive:true,withFileTypes:true})) {
    const file=join(item.parentPath,item.name)
    if(item.isFile() && !item.name.startsWith('.')) entries.set('lib/files/'+relative(readers,file).split(sep).join('/'),readFileSync(file))
  }
  function overlay(folder,sub='') {
    for(const item of readdirSync(folder,{withFileTypes:true})) {
      const path=join(folder,item.name)
      if (item.name.startsWith('.') || item.name==='node_modules') continue
      if (item.isDirectory()) overlay(path,sub+item.name+'/')
      else if (/\.(mjs|ts\.in|tsx\.in|css|json|svg|txt|md)$/.test(item.name)) add(path,sub+item.name.replace(/\.in$/,''))
    }
  }
  overlay(join(kit,'starter'))
  entries.set('.gitignore',entries.get('.gitignore')+'\n/public/work/\n')
  const config = JSON.parse(read(join(root,'365.json')))
  entries.set('365.json',serialise({
    ...config,slug,name:profile.title,tagline:profile.tasks[0].ask,description:profile.description,
    subjects:[profile.subjectKey],audiences:['teacher','student'],usesAi:false,
    repoUrl:'https://github.com/evoke-AI-lab/365-app-template',screenshots:[],
  }))
  entries.set('lesson/release.json',serialise({
    key:slug,slug,day,type,preset:profile.tasks[0].code,
  }))
  // An extracted example may sit inside another pnpm or npm workspace. Never trace or copy its parent.
  const standalone = "output: 'standalone',"
  entries.set('next.config.ts',swap(entries.get('next.config.ts'),standalone,
    standalone+"\n  outputFileTracingRoot: process.cwd(),\n  turbopack: { root: process.cwd() },"))
  const pkg = JSON.parse(read(join(root,'package.json')))
  pkg.name='dd365-'+slug
  delete pkg.scripts.classroom
  const prepare='node scripts/prepare.mjs'
  Object.assign(pkg.scripts,{
    dev:prepare+' --dev && next dev -p 3651',
    lesson:prepare, build:prepare+' && next build', test:prepare+' && vitest run',
  })
  entries.set('package.json',serialise(pkg))
  const zh='const zhHK = {', en='const en: Record<Key, string> = {'
  const chinese=swap(entries.get('lib/i18n.ts'),zh,zh+"\n  loading: '正在準備課堂材料…', loadFailed: '未能載入課堂材料，請檢查連線。', retry: '重新載入', needsJs: '請啟用 JavaScript 再試。',")
  entries.set('lib/i18n.ts',swap(chinese,en,en+"\n  loading: 'Preparing the activity…', loadFailed: 'Check the connection and try again.', retry: 'Reload', needsJs: 'Enable JavaScript and try again.',")
    +'\n'+read(join(kit,'desk.ts.in'))+'\n'+read(join(kit,'activity.ts.in')).replace('/*PROFILE*/',()=>serialise(profile).trim()))
  entries.set('app/globals.css',read(join(root,'app/globals.css'))+'\n'+read(join(kit,'surface.css')))
  const rules=swap(read(join(root,'AGENTS.md')),/## Make an app from it\n[\s\S]*?(?=\n\| Where \|)/,
    '## Classroom app\n\nThe demo was replaced by a local activity. Keep the portal shell, sign-in and shared rules.\n')
  const lesson=swap(rules,'## Commands',
    'The classroom app uses lesson/activity.mjs and lesson/profile.mjs. See README.md for its handoff and classroom tests.\n'
    +'It asks no AI. To add a question to the AI, follow "AI" below, and set `usesAi` in 365.json to `true`.\n\n## Commands')
  entries.set('AGENTS.md',swap(lesson,'| `pnpm test` |',
    '| `pnpm lesson` | Build `lesson/` into `public/work/`. The other commands do it by themselves |\n| `pnpm test` |'))
  add(join(kit,'profiles',type+'-view.mjs'),'lesson/profile.mjs')
  add(join(kit,'profiles',type+'.test.ts.in'),'app/profile.test.ts')
  add(join(kit,'icons',type+'.svg'),'lesson/resources/app-icon.svg')
  entries.set('README.md','# '+profile.title['zh-HK']+' / '+profile.title.en+'\n\n'+read(join(kit,'project.md'))
    .replaceAll('PRESET1',profile.tasks[0].code).replaceAll('PRESET2',profile.tasks[1].code))
  // Claim exclusively only after reading and validating the whole source set.
  mkdirSync(target)
  for (const [name,content] of entries) {
    const file=join(target,name)
    mkdirSync(dirname(file),{recursive:true})
    writeFileSync(file,content,{flag:'wx'})
  }
  console.log('Created '+target+'\nNext: cd into the new app, then pnpm install --frozen-lockfile && pnpm test && pnpm dev')
  console.log('Teacher  http://localhost:3651/?prepare=20#'+profile.tasks[0].code)
  console.log('Student  http://localhost:3651/?ddstep=2#'+profile.tasks[0].code)
  console.log('Local only. Set the real repository URL and review 365.json before registration.')
}

try {
  await create(parse(process.argv.slice(2)))
} catch(error) {
  console.error(error.message)
  process.exitCode=1
}
