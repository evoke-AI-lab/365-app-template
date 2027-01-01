import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const dir = mkdtempSync(join(tmpdir(), '365-classroom-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const run = (...args: string[]) => spawnSync(process.execPath, ['scripts/classroom.mjs', ...args], { encoding: 'utf8' })
const read = (d: string, file: string) => readFileSync(join(d, file), 'utf8')
const json = (d: string, file: string) => JSON.parse(read(d,file))

describe('optional classroom starter', () => {
  for (const type of ['lab','game','studio','tool']) {
    it('makes an independent ' + type + ' with a guarded page, two tasks and no AI requirement', () => {
      const out = join(dir, 'school-' + type)
      const result = run(type, out, '--day', '032')
      expect(result.status, result.stderr).toBe(0)
      const app = json(out,'365.json')
      expect(app.slug).toBe('school-' + type)
      expect(app.usesAi).toBe(false)
      expect(app.name['zh-HK']).toBeTruthy()
      expect(app.name.en).toBeTruthy()
      expect(json(out,'lesson/release.json')).toMatchObject({key:app.slug,day:'032',type})
      expect(read(out,'app/page.tsx')).toContain('await getUser()')
      expect(read(out,'app/page.tsx')).toContain('if (!user) return <Notice')
      expect(read(out,'lib/i18n.ts')).toContain('dd365Lessons')
      expect(read(out,'lib/i18n.ts')).toContain('aiOff')
      expect(read(out,'next.config.ts')).toContain('outputFileTracingRoot: process.cwd()')
      expect(read(out,'lesson/room/frame.mjs')).toContain('beforeunload')
      expect(read(out,'lesson/room/records.mjs')).toContain('teacherNotes')
      expect(read(out,'lesson/room/board.mjs')).toContain('boardSession')
      expect(read(out,'lesson/activity.mjs')).toContain('dd365:add-evidence')
      expect(json(out,'package.json').scripts['setup:deploy']).toBeTruthy()
      expect(read(out,'pnpm-lock.yaml')).toEqual(read('.','pnpm-lock.yaml'))
      for (const name of ['.git','.env.local','.next','node_modules','app/api/chat','app/DemoForm.tsx','classroom','scripts/classroom.mjs']) {
        expect(existsSync(join(out,name))).toBe(false)
      }
    })
  }
  it('can start without choosing a day and never uses the publication day as a file identifier', () => {
    const dest=join(dir,'a-local-copy')
    expect(run('lab',dest,'--slug','garden-lab').status).toBe(0)
    expect(json(dest,'lesson/release.json')).toMatchObject({day:null,key:'garden-lab'})
    expect(json(dest,'365.json').slug).toBe('garden-lab')
  })
  it('refuses existing folders, unsafe names and unknown arguments before writing', () => {
    const target=join(dir,'taken')
    mkdirSync(target)
    writeFileSync(join(target,'README.md'),'keep my work')
    expect(run('lab',target).status).not.toBe(0)
    expect(read(target,'README.md')).toBe('keep my work')
    expect(existsSync(join(target,'365.json'))).toBe(false)
    const missing=join(dir,'absent')
    for (const args of [['x',missing],['lab',missing,'--slug','../out'],['tool',missing,'--day','366'],
      ['game',missing,'--day','000'],['lab',missing,'--publish'],['studio',missing,'--slug','x:y']]) {
      expect(run(...args).status).not.toBe(0)
      expect(existsSync(missing)).toBe(false)
    }
  })
})

describe('classroom defaults', () => {
  it('keeps a single toolbar, readable selected tabs and a usable filename before a day is assigned', () => {
    const target = join(dir, 'fresh-lab')
    expect(run('lab', target).status).toBe(0)
    const frame = read(target, 'lesson/room/frame.mjs')
    expect(frame).not.toContain("row('native'")
    expect(frame).toContain('lesson.slug')
    expect(read(target, 'lesson/activity.css')).toMatch(/\.tasks button:not\(\[aria-pressed=true\]\)/)
  })
  it('carries forward the template rules and shared AI controls when available, without a demo chat route', () => {
    const target = join(dir, 'classroom-rules')
    expect(run('game', target).status).toBe(0)
    for (const name of ['rules.test.ts', '.cursor/rules/365-app.mdc', 'lib/ai-route.ts', 'lib/ai-route.test.ts',
      'lib/use-answer.ts', 'lib/use-answer.test.ts', 'components/AiNotice.tsx', 'components/AiNotice.test.ts',
      'components/FilePicker.tsx', 'scripts/pdfjs.mjs', 'lib/files/read.ts', 'lib/files/read.test.ts',
      'lib/place.ts', 'lib/kept-work.ts', 'lib/kept-work.test.ts', 'lib/browser-shelf.ts', 'lib/browser-shelf.test.ts',
      'lib/portal-shelf.ts', 'lib/portal-shelf.test.ts']) {
      expect(existsSync(join(target, name))).toBe(existsSync(name))
      if (existsSync(name)) expect(read(target, name)).toEqual(read('.', name))
    }
    const letter = 'lib/files/fixtures/letter-word.doc' // no text, so it has to come along byte by byte
    expect(readFileSync(join(target, letter)).equals(readFileSync(letter))).toBe(true)
    expect(existsSync(join(target, 'app/api/chat/route.ts'))).toBe(false)
    const rules = read(target, 'AGENTS.md')
    for (const left of ['Replace the demo:', 'pnpm classroom lab', 'scripts/classroom.mjs']) expect(rules).not.toContain(left)
    expect(rules).toContain('pnpm lesson')
  })
})

describe('an app that was made here', () => {
  // The tests of the app itself, as its author runs them. They are not collected here, because they are made with the app.
  const target = join(dir, 'its-own-tests')
  const inApp = (command: string, ...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(command, args, { cwd: target, encoding: 'utf8', env: { ...process.env, PORTAL_URL: '' } })
    return { status, output: stdout + stderr }
  }
  const vitest = (...files: string[]) => inApp(process.execPath, 'node_modules/vitest/vitest.mjs', 'run', ...files)
  const passed = expect.objectContaining({ status: 0 })

  beforeAll(() => {
    expect(run('tool', target).status).toBe(0)
    symlinkSync(join(process.cwd(), 'node_modules'), join(target, 'node_modules'))
    expect(inApp('git', 'init', '-q')).toEqual(passed) // rules.test.ts reads the files that git would keep
    expect(inApp(process.execPath, 'scripts/prepare.mjs')).toEqual(passed)
  })

  it('passes its own tests', () => {
    expect(vitest()).toEqual(passed)
  }, 60_000)

  it('does not pass them when its lesson opens the browser\'s storage by itself, past lib/kept-work.ts', () => {
    const file = join(target, 'lesson/drawing.mjs'), drawing = readFileSync(file, 'utf8')
    writeFileSync(file, `${drawing}\nindexedDB.open('mine')\n`)
    const { status, output } = vitest('rules.test.ts')
    writeFileSync(file, drawing)
    expect(status).not.toBe(0)
    expect(output).toContain('lesson/drawing.mjs')
  }, 60_000)

  it('passes them too when its author adds AI and says so in 365.json', () => {
    mkdirSync(join(target, 'app/api/chat'), { recursive: true })
    cpSync('app/api/chat/route.ts', join(target, 'app/api/chat/route.ts'))
    writeFileSync(join(target, '365.json'), JSON.stringify({ ...json(target, '365.json'), usesAi: true }))
    expect(vitest('rules.test.ts', 'app')).toEqual(passed)
  }, 60_000)
})
