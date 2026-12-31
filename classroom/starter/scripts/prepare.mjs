// Deterministic, app-local build. The inputs are versioned with this project.
// No server request, identity or browser input participates in the bundle.
import { build, transform } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { resolve, relative, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import nextEnv from '@next/env'
const { loadEnvConfig } = nextEnv

const root = dirname(dirname(fileURLToPath(import.meta.url)))
process.chdir(root)
loadEnvConfig(root, process.argv.includes('--dev'))
const read = (file) => readFileSync(file,'utf8')
const product = JSON.parse(read('365.json'))
const {views} = JSON.parse(read('lesson/course.json'))
const portal = !!process.env.PORTAL_URL?.trim()
const base = portal ? '/'+product.slug : ''
const localFile = path => {
  const file = resolve('lesson', path)
  if (relative('lesson',file).startsWith('..')) throw Error('Bad lesson path')
  return file
}
if (!views.length || views[0].key!=='main') throw Error('A main activity is required')
const known = new Set()
const output = 'public/work'
mkdirSync(output, {recursive:true})
const options = {target:['safari16.4','chrome112','firefox116'], minify:true, charset:'utf8',legalComments:'inline'}
// Set the identity-safe path at build time just as Next sets it in its browser bundle.
for (const view of views) {
  const {entry,styles,key,markup} = view
  if(!/^[a-z][a-z0-9-]*$/.test(key)||known.has(key)) throw Error('Unexpected activity')
  known.add(key)
  if (/<script|<iframe|onerror=|javascript:/i.test(markup)) throw Error('Use static activity markup only')
  const settings = view.constants ? JSON.parse(read(localFile(view.constants))) : {}
  const definitions = {...settings, 'process.env.NEXT_PUBLIC_BASE_PATH':base, 'process.env.NEXT_PUBLIC_365_SLUG':product.slug}
  const result = await build({
    ...options, platform:'browser',format:'iife',bundle:true,write:false,metafile:true,
    entryPoints:[localFile(entry)],
    loader:{'.webp':'dataurl','.jpg':'dataurl','.png':'dataurl'},
    define:Object.fromEntries(Object.entries(definitions).map(([name,value])=>[name,JSON.stringify(value)])),
  })
  const code = result.outputFiles[0].text
  // Kept work has one door, which asks the user first and keeps each user's apart. Nothing else opens the browser's storage.
  if (Object.keys(result.metafile.inputs).some(file => file !== 'lib/kept-work.ts' && /\bindexedDB\b/.test(read(file)))) throw Error('Keep work in the browser through lib/kept-work.ts')
  if (/\b(?:localStorage|sessionStorage|AI_API_KEY)\b|document\.cookie|navigator\.serviceWorker|x-365-identity/.test(code)) throw Error('Do not use shared storage or server credentials in a lesson')
  const rawStyle = styles.map(f=>read(localFile(f))).join('\n')
  // Reserve the height of the authenticated bar without shrinking independent editions.
  const style = portal ? rawStyle.replace(/(?<![\d.])100(d?vh)\b/g,'calc(100$1 - var(--dd365-inset, 0px))') : rawStyle
  const css = await transform(style,{...options,loader:'css'})
  writeFileSync(output+'/'+key+'.js',code)
  writeFileSync(output+'/'+key+'.css',css.code)
}
for (const file of readdirSync(output)) {
  if (/^[a-z][a-z0-9-]*\.(?:js|css)$/.test(file) && !known.has(file.split('.')[0])) rmSync(output+'/'+file)
}
cpSync('lesson/resources/app-icon.svg',output+'/mark.svg')
if(existsSync('lesson/resources')) cpSync('lesson/resources',output+'/resources',{recursive:true})
