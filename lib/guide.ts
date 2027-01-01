// What `guide` in 365.json may hold, by the portal's own rules. The portal takes no guide that has a mistake, and says so only to its
// super admins, so guide.test.ts looks for one before that. The app itself does not use this file.

const LANGUAGES = ['zh-HK', 'en'] as const
const A_FILE_TO_TAKE = /\.(pdf|docx|pptx|zip)$/i

type Fields = Record<string, unknown>
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

/** `owner/repo/branch/path…` of an address at which GitHub sends a file itself, or `null` for any other address. */
function fileAt(address: unknown): string[] | null {
  if (typeof address !== 'string' || !URL.canParse(address)) return null
  const { protocol, hostname, pathname } = new URL(address)
  const parts = pathname.split('/').slice(1)
  if (protocol !== 'https:') return null
  if (hostname === 'raw.githubusercontent.com') return parts
  return hostname === 'github.com' && parts[2] === 'raw' ? [parts[0], parts[1], ...parts.slice(3)] : null
}

/** Each place in `guide` that the portal refuses, and each name that it does not know and would leave out without a word. */
export function guideMistakes(guide: unknown, repoUrl: string): string[] {
  const found: string[] = []
  const wrong = (where: string, why: string) => void found.push(`${where}: ${why}`)

  function fields(value: unknown, where: string, known: readonly string[]): Fields | null {
    if (!isFields(value)) return wrong(where, `must have ${known.join(', ')}`), null
    for (const name of Object.keys(value)) if (!known.includes(name)) wrong(`${where}.${name}`, `is no name that the portal knows (${known.join(', ')})`)
    return value
  }
  function text(value: unknown, where: string, most: number) {
    const length = typeof value === 'string' ? value.trim().length : 0
    if (length === 0) wrong(where, 'needs a text')
    if (length > most) wrong(where, `has ${length} characters, at most ${most} are allowed`)
  }
  function inBoth(value: unknown, where: string, most: number) {
    const texts = fields(value, where, LANGUAGES)
    if (texts) for (const language of LANGUAGES) text(texts[language], `${where}.${language}`, most)
  }
  function each(value: unknown, where: string, most: number, check: (item: unknown, where: string) => void) {
    if (value === undefined) return
    if (!Array.isArray(value)) return wrong(where, 'must be a list')
    if (value.length > most) wrong(where, `has ${value.length}, at most ${most} are allowed`)
    value.forEach((item, i) => check(item, `${where}.${i}`))
  }
  function file(address: unknown, where: string) {
    const [owner, repo] = fileAt(address) ?? []
    if (`https://github.com/${owner}/${repo}`.toLowerCase() !== repoUrl.replace(/(\.git)?\/?$/, '').toLowerCase()) wrong(where, 'must be a file of this repository, at https://raw.githubusercontent.com/<owner>/<repo>/main/…')
    else if (!A_FILE_TO_TAKE.test(new URL(String(address)).pathname)) wrong(where, 'must end in .pdf, .docx, .pptx or .zip')
  }

  if (guide === undefined || guide === null) return found
  const parts = fields(guide, 'guide', ['search', 'classroom', 'faq', 'materials'])
  if (!parts) return found
  const words = parts.search === undefined ? null : fields(parts.search, 'guide.search', LANGUAGES)
  for (const language of LANGUAGES) each(words?.[language], `guide.search.${language}`, 15, (word, where) => text(word, where, 40))
  if (parts.classroom !== undefined && parts.classroom !== null) inBoth(parts.classroom, 'guide.classroom', 1200)
  each(parts.faq, 'guide.faq', 6, (item, where) => {
    const one = fields(item, where, ['question', 'answer'])
    if (!one) return
    inBoth(one.question, `${where}.question`, 120)
    inBoth(one.answer, `${where}.answer`, 600)
  })
  each(parts.materials, 'guide.materials', 6, (item, where) => {
    const one = fields(item, where, ['url', 'name'])
    if (!one) return
    file(one.url, `${where}.url`)
    inBoth(one.name, `${where}.name`, 80)
  })
  return found
}

/** The paths in this repository of the materials that are named on `main`. An address with another version cannot be looked up here. */
export function filesOnMain(guide: unknown): string[] {
  const materials = isFields(guide) && Array.isArray(guide.materials) ? guide.materials : []
  return materials.flatMap((item) => {
    const [, , branch, ...path] = (isFields(item) && fileAt(item.url)) || []
    return branch === 'main' ? [decodeURIComponent(path.join('/'))] : []
  })
}
