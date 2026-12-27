// Only teacher-selected presets travel in a link. Never copy the open location, arbitrary hashes or a project state.
export const text = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (k) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[k]
  )
export function pressUrl(href, base, a, step) {
  if (![0, 1, 2].includes(step) || !['', '/' + a.slug].includes(base) || !/^[a-z0-9-]+$/.test(a.slug)) return ''
  const url = new URL(href)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    /^(?:127\.|0\.0\.0\.0|\[::1?\]$)|(^|\.)localhost\.?$/i.test(url.hostname)
  )
    return ''
  if (!/^#[A-Za-z0-9-]{1,25}$/.test(a.start)) return ''
  const path = base || '/'
  const known = new URL(path + a.start, url.origin)
  if (known.origin !== url.origin || known.pathname !== path || !/^#[A-Za-z0-9-]{1,25}$|^$/.test(known.hash))
    return ''
  known.search = ''
  known.searchParams.set('ddstep', String(step + 1))
  return known.href
}
export function readStep(search) {
  const q = new URLSearchParams(search).getAll('ddstep')
  return q.length === 1 && /^[123]$/.test(q[0]) ? Number(q[0]) - 1 : -1
}
export function prepTime(search) {
  const [time, ...rest] = new URLSearchParams(search).getAll('prepare')
  if (rest.length || !['1', '5', '10', '20'].includes(time)) return 0
  return time === '1' ? 10 : Number(time)
}
// A case number can select a built-in activity only. Never concatenate an
// arbitrary fragment (e.g. a teacher's private diagram) into a student link.
export function lessonAt(source, code) {
  if (!source.choices || !Object.hasOwn(source.choices, code)) return source
  return { ...source, ...source.choices[code] }
}
export function classTask(a, index) {
  return { step: index + 1, code: a.code || a.view || 'main', prompt: a[['ask', 'doIt', 'explain'][index]] }
}
export function previewURL(href, a, index) {
  if (![0, 1, 2].includes(index) || !/^#[A-Za-z0-9-]{1,25}$/.test(a.start)) return ''
  const url = new URL(href)
  if (!['http:', 'https:'].includes(url.protocol)) return ''
  url.search = '?ddstep=' + (index + 1)
  url.hash = a.start
  return url.href
}
export function mins(n) {
  if (n === 5) return [1, 3, 1]
  if (n === 10) return [2, 6, 2]
  if (n === 20) return [3, 13, 4]
  throw new Error('Unknown lesson duration')
}
// Keep file identity stable if a calendar day changes. Every new response is pinned to an authored task.
export function card(a, answers, activity) {
  if (!validActivity(activity, true)) throw new Error('A task is required')
  return JSON.stringify({format:'DD365-Response', version:3, id:a.id, view:a.view, activity, answers})
}
export const maxCard = 10000
export const maxGroup = 50
const validText = (x, max) =>
  typeof x === 'string' &&
  x.length <= max &&
  !/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(x)
function hasFields(x, ...fields) {
  return (
    x !== null &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    Object.keys(x).length === fields.length &&
    fields.every((key) => Object.hasOwn(x, key))
  )
}
function validActivity(activity, coded = false) {
  if (!hasFields(activity, 'step', 'prompt', ...(coded ? ['code'] : [])) || ![1, 2, 3].includes(activity.step))
    return false
  if (coded && (typeof activity.code !== 'string' || !/^[A-Za-z0-9-]{1,25}$/.test(activity.code))) return false
  const { prompt } = activity
  return hasFields(prompt, 'zh-HK', 'en') && Object.values(prompt).every((x) => validText(x, 500) && x.trim())
}
export function readCard(a, s, { withActivity = false } = {}) {
  if (typeof s !== 'string' || s.length > maxCard) throw new Error('Invalid size')
  const k = JSON.parse(s)
  if (
    k?.version !== 3 ||
    k.format !== 'DD365-Response' ||
    k.id !== a.id || k.view !== a.view ||
    !hasFields(k, 'format','version','id','view','activity','answers') ||
    !validActivity(k.activity, true) ||
    !Object.hasOwn(a.choices, k.activity.code) ||
    !Array.isArray(k.answers) ||
    k.answers.length !== 3 ||
    !k.answers.every((x) => validText(x, 240)) ||
    !k.answers.some((x) => x.trim())
  )
    throw new Error('Wrong activity or response')
  return withActivity ? { answers: k.answers, activity: k.activity ?? null } : k.answers
}
export function mergeCards(a, previous, incoming, options) {
  const list = previous.slice(0, maxGroup)
  let skipped = 0
  for (const s of incoming) {
    if (list.length >= maxGroup) {
      skipped++
      continue
    }
    try {
      list.push(readCard(a, s, options))
    } catch {
      skipped++
    }
  }
  return { list, skipped }
}
export const clockValue = (seconds) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
