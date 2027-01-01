import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import manifest from '../365.json'
import { filesOnMain, guideMistakes } from './guide'

const REPO = 'https://github.com/o/365-app-001-goals'
const FILES = 'https://raw.githubusercontent.com/o/365-app-001-goals/main/print'
const both = (text: string) => ({ 'zh-HK': text, en: text })
const material = (url = `${FILES}/blank.pdf`) => ({ url, name: both('Blank goal card (A4)') })
const question = { question: both('What paper?'), answer: both('A4, upright.') }
const whole = { search: { 'zh-HK': ['A4', '學習單'], en: ['goal setting'] }, classroom: both('For a class teacher.'), faq: [question], materials: [material()] }
const times = <T,>(n: number, of: T) => Array.from({ length: n }, () => of)
/** Only the places, without the words about each. */
const places = (guide: unknown) => guideMistakes(guide, REPO).map((mistake) => mistake.split(': ')[0])

describe('365.json', () => {
  const { guide } = manifest as { guide?: unknown }

  it('has no "guide", or one that the portal takes', () => {
    expect(guideMistakes(guide, manifest.repoUrl)).toEqual([])
  })

  it('names as materials only files that are in this repository', () => {
    expect(filesOnMain(guide).filter((path) => !existsSync(join(import.meta.dirname, '..', path)))).toEqual([])
  })
})

describe('guideMistakes', () => {
  it('finds none in a whole guide, in any part of one, or where there is none', () => {
    for (const guide of [whole, { classroom: whole.classroom }, { search: { en: ['goal'] } }, { classroom: null, faq: [] }, {}, null, undefined]) expect(guideMistakes(guide, REPO)).toEqual([])
  })

  it('takes each part at the portal\'s limit', () => {
    expect(places({
      search: { 'zh-HK': times(15, '字'.repeat(40)), en: times(15, 'w'.repeat(40)) }, classroom: both('字'.repeat(1200)),
      faq: times(6, { question: both('字'.repeat(120)), answer: both('字'.repeat(600)) }), materials: times(6, { ...material(), name: both('字'.repeat(80)) }),
    })).toEqual([])
  })

  it.each<[string, unknown, string[]]>([
    ['something that is no block', 'A4', ['guide']],
    ['a 16th word', { search: { en: times(16, 'goal') } }, ['guide.search.en']],
    ['a word of 41 characters, and a blank one', { search: { 'zh-HK': ['字'.repeat(41), ' '] } }, ['guide.search.zh-HK.0', 'guide.search.zh-HK.1']],
    ['words that are no list', { search: { en: 'goal' } }, ['guide.search.en']],
    ['the class in one language', { classroom: { 'zh-HK': '班主任課' } }, ['guide.classroom.en']],
    ['1,201 characters about the class', { classroom: { ...both('x'), en: 'x'.repeat(1201) } }, ['guide.classroom.en']],
    ['a 7th question', { faq: times(7, question) }, ['guide.faq']],
    ['a question and an answer that are too long', { faq: [{ question: both('x'.repeat(121)), answer: both('x'.repeat(601)) }] }, ['guide.faq.0.question.zh-HK', 'guide.faq.0.question.en', 'guide.faq.0.answer.zh-HK', 'guide.faq.0.answer.en']],
    ['a question without an answer', { faq: [{ question: question.question }] }, ['guide.faq.0.answer']],
    ['a 7th material', { materials: times(7, material()) }, ['guide.materials']],
    ['the name of a material of 81 characters', { materials: [{ ...material(), name: { ...both('x'), en: 'x'.repeat(81) } }] }, ['guide.materials.0.name.en']],
    ['a material without an address', { materials: [{ name: both('x') }] }, ['guide.materials.0.url']],
    ['a path in the place of an address', { materials: [material('print/blank.pdf')] }, ['guide.materials.0.url']],
    ['a file in another repository', { materials: [material('https://raw.githubusercontent.com/o/other/main/blank.pdf')] }, ['guide.materials.0.url']],
    ['a file on another site', { materials: [material('https://example.com/o/365-app-001-goals/main/blank.pdf')] }, ['guide.materials.0.url']],
    ['GitHub\'s page about a file', { materials: [material(`${REPO}/blob/main/print/blank.pdf`)] }, ['guide.materials.0.url']],
    ['a file on a branch, which nobody has to approve', { materials: [material(`${FILES.replace('main', 'new-cards')}/blank.pdf`)] }, ['guide.materials.0.url']],
    ['a file of a pull request', { materials: [material(`${FILES.replace('main', 'refs/pull/1/head')}/blank.pdf`)] }, ['guide.materials.0.url']],
    ['a picture as a material', { materials: [material(`${FILES}/blank.png`)] }, ['guide.materials.0.url']],
    ['names that the portal would leave out without a word', { ...whole, FAQ: [], search: { zh: ['目標'] } }, ['guide.FAQ', 'guide.search.zh']],
  ])('finds %s', (_what, guide, where) => {
    expect(places(guide)).toEqual(where)
  })

  it('takes a file on main however GitHub writes that, and one of a single commit, which nobody can exchange', () => {
    for (const version of ['main', 'HEAD', 'refs/heads/main', '3bbc0192698faff3f380bb187a363c73247da8bd']) expect(places({ materials: [material(FILES.replace('main', version) + '/blank.pdf')] }), version).toEqual([])
  })

  it('counts characters as a reader does, and as the portal does', () => {
    expect(places({ search: { 'zh-HK': ['𨋢'.repeat(40)] } })).toEqual([])
    expect(places({ search: { 'zh-HK': ['𨋢'.repeat(41)] } })).toEqual(['guide.search.zh-HK.0'])
  })

  it('takes a file name with Chinese letters, capitals or a query, and the other address that GitHub has for a file', () => {
    expect(places({ materials: [material(`${FILES}/工作紙.PDF?raw=1`), material(`${REPO}/raw/main/print/blank.docx`)] })).toEqual([])
  })
})

describe('filesOnMain', () => {
  it('has the path of each material that is named on main, and leaves out what it cannot look up', () => {
    expect(filesOnMain({ materials: [material(), material(`${FILES}/%E5%B7%A5.pdf`), material(`${REPO}/raw/main/a.zip`), material(`${FILES.replace('main', '3bbc0192698faff3f380bb187a363c73247da8bd')}/old.pdf`), material('no address')] })).toEqual(['print/blank.pdf', 'print/工.pdf', 'a.zip'])
    expect(filesOnMain({ materials: [material(`${FILES.replace('main', 'refs/heads/main')}/blank.pdf`), material(`${FILES.replace('main', 'HEAD')}/blank.pdf`)] })).toEqual(['print/blank.pdf', 'print/blank.pdf'])
    expect(filesOnMain({ materials: [material(`${FILES}/100%.pdf`)] })).toEqual(['print/100%.pdf']) // no such file, and not an error about the address
    for (const guide of [undefined, null, 'A4', {}, { materials: 'x' }]) expect(filesOnMain(guide)).toEqual([])
  })
})
