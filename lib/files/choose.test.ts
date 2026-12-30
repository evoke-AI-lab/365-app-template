import { describe, expect, it } from 'vitest'
import { chosenFrom, dropped, withMore } from './choose'

const file = (name: string, text = 'x') => new File([text], name, { lastModified: 1 })
const chosen = (path: string, text = 'x') => ({ file: file(path.split('/').at(-1)!, text), path })
const paths = (list: { path: string }[]) => list.map(({ path }) => path)

describe('withMore', () => {
  it('puts the files in the order of their names, as a person counts', () => {
    expect(paths(withMore([chosen('page 10.jpg')], [chosen('page 9.jpg'), chosen('Page 1.jpg')]))).toEqual(['Page 1.jpg', 'page 9.jpg', 'page 10.jpg'])
  })

  it('leaves out what the computer put into a folder for itself', () => {
    const inFolder = ['1A/.DS_Store', '1A/a.jpg', '1A/Thumbs.db', '1A/.git/config', '__MACOSX/1A/._a.jpg', '1A/~$report.docx', '1A/desktop.ini']
    expect(paths(withMore([], inFolder.map((p) => chosen(p))))).toEqual(['1A/a.jpg'])
  })

  it('has a file once that was chosen twice, and two of the same name in different folders', () => {
    expect(paths(withMore([chosen('1A/a.jpg')], [chosen('1A/a.jpg'), chosen('1B/a.jpg')]))).toEqual(['1A/a.jpg', '1B/a.jpg'])
  })
})

describe('chosenFrom', () => {
  it('keeps the folders of a file that came with a folder', () => {
    const inFolder = Object.defineProperty(file('a.jpg'), 'webkitRelativePath', { value: '1A/a.jpg' })
    expect(paths(chosenFrom([inFolder, file('b.jpg')]))).toEqual(['1A/a.jpg', 'b.jpg'])
  })
})

describe('dropped', () => {
  const entryOf = (path: string, content: File | object[][]) => ({
    fullPath: `/${path}`,
    isFile: content instanceof File,
    file: (done: (f: File) => void) => done(content as File),
    createReader: () => {
      const portions = [...(content as object[][]), []]
      return { readEntries: (done: (e: object[]) => void) => done(portions.shift()!) }
    },
  })
  const drop = (entries: object[]) => ({ items: entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry, getAsFile: () => null })) }) as unknown as DataTransfer

  it('goes through a folder to its end, though the browser gives it in portions, and into the folders in it', async () => {
    const folder = entryOf('1A', [[entryOf('1A/a.jpg', file('a.jpg'))], [entryOf('1A/more', [[entryOf('1A/more/b.jpg', file('b.jpg'))]])]])
    expect(paths(await dropped(drop([folder, entryOf('c.pdf', file('c.pdf'))])))).toEqual(['1A/a.jpg', '1A/more/b.jpg', 'c.pdf'])
  })
})
