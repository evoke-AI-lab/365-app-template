import { describe, expect, it } from 'vitest'
import { kindOf } from './kind'

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const why = (name: string, start: string, type = '') => {
  try {
    return kindOf(name, type, bytes(start))
  } catch (e) {
    return `no: ${(e as { why: string }).why}`
  }
}

describe('kindOf', () => {
  it('knows a file by how it begins, whatever its name says', () => {
    expect(why('homework.txt', '%PDF-1.7')).toBe('pdf')
    expect(why('image', '\x89PNG\r\n\x1a\n')).toBe('picture')
    expect(why('photo.png', '\xff\xd8\xff\xe0')).toBe('picture')
    expect(why('a', 'RIFF\x10\0\0\0WEBPVP8 ')).toBe('picture')
    expect(why('a', 'BM\x36\x10\0\0\0\0\0\0\x36\0\0\0')).toBe('picture')
    expect(why('a', 'GIF89a\x10\0\x10\0\x80\0\0')).toBe('picture')
    expect(why('scan', '\0\0junk before it\n%PDF-1.4')).toBe('pdf')
    for (const [name, type] of [['scan.PDF', ''], ['scan', 'application/pdf']]) expect(why(name, 'junk before it\n%PDF-1.4', type)).toBe('pdf')
    expect(why('IMG_1.HEIC', '\0\0\0\x24ftypheic')).toBe('picture')
    expect(why('IMG_2.MOV', '\0\0\0\x14ftypqt  ')).toBe('video')
    expect(why('clip.mp4', '\0\0\0\x20ftypisom')).toBe('video')
    expect(why('clip.webm', '\x1aE\xdf\xa3\x01')).toBe('video')
  })

  it('tells the Office files apart by name or type, and says why it cannot read some', () => {
    expect(why('報告.docx', 'PK\x03\x04')).toBe('word')
    expect(why('Slides.PPTX', 'PK\x03\x04')).toBe('slides')
    expect(why('download', 'PK\x03\x04', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('sheet')
    expect(why('letter.doc', 'PK\x03\x04')).toBe('word')
    expect(why('all.zip', 'PK\x03\x04')).toBe('no: unsupported')
    for (const name of ['old.doc', 'locked.docx', 'download']) expect(why(name, '\xd0\xcf\x11\xe0')).toBe('oldOffice')
  })

  it('knows an RTF file, which a Mac or an old program may have called a Word file', () => {
    for (const name of ['letter.rtf', 'letter.doc']) expect(why(name, '{\\rtf1\\ansi')).toBe('rtf')
  })

  it('knows an OpenDocument file by what its zip says first, and by its name when it was packed again', () => {
    const packed = (kind: string) => `PK\x03\x04${'\x00'.repeat(26)}mimetypeapplication/vnd.oasis.opendocument.${kind}`
    for (const kind of ['text', 'spreadsheet', 'presentation', 'text-template']) expect(why('download', packed(kind)), kind).toBe('openDocument')
    expect(why('sent as.docx', packed('text'))).toBe('openDocument')
    expect(why('marks.ODS', 'PK\x03\x04')).toBe('openDocument')
    expect(why('drawing.odg', packed('graphics'))).toBe('no: unsupported')
  })

  it('knows a Pages, Keynote or Numbers file by its name, its type or a part in it', () => {
    for (const name of ['Letter.pages', 'talk.KEY', 'marks.numbers']) expect(why(name, 'PK\x03\x04'), name).toBe('iwork')
    expect(why('download', 'PK\x03\x04', 'application/vnd.apple.keynote')).toBe('iwork')
    expect(why('download', `PK\x03\x04${'\x00'.repeat(26)}Index/Document.iwa`)).toBe('iwork')
    expect(why('private.key', '-----BEGIN')).toBe('text')
  })

  it('takes what looks like text as text, code and Big5 too, and nothing else', () => {
    expect(why('notes', 'Hello\r\n\tworld')).toBe('text')
    expect(why('main.ts', 'export const a = 1\n', 'video/mp2t')).toBe('text')
    expect(why('big5.csv', '\xa9m\xa6W,\xa4\xc0\xbc\xc6')).toBe('text')
    expect(why('utf16.txt', '\xff\xfeH\0i\0')).toBe('text')
    expect(why('program.exe', 'MZ\x90\0\x03')).toBe('no: unsupported')
    expect(why('drawing.svg', '<svg xmlns="…">', 'image/svg+xml')).toBe('picture')
  })

  it('takes a text as text that begins like a picture, a video, a sound or a PDF', () => {
    for (const start of ['BMI,Height\n21.5,160\n', 'BM is a unit\n', 'GIF89a is a format', 'The ftyp box\n', 'OggS is a mark', 'fLaC is one too', 'ID3 is a tag', '# makes %PDF-1.4 files\nimport x\n', 'From: a\r\n\r\n%PDF-1.4']) {
      expect(why('notes', start), start).toBe('text')
    }
  })

  // The list is "Accepted file types" at https://developers.openai.com/api/docs/guides/file-inputs, as it was on 31 December 2026.
  it('takes every kind of text on the list of the AI provider as text, by its name and by its type', () => {
    const names = ('asm bat c cc conf cpp css cxx def dic eml h hh htm html ics ifb in js json ksh list log markdown md mht mhtml mime mjs nws pl py rst s sql srt text ' +
      'txt vcf vtt xml csv tsv iif').split(' ')
    const types = ('application/javascript application/typescript text/xml text/x-shellscript text/x-rst text/x-makefile text/x-lisp text/x-asm text/vbscript text/css ' +
      'message/rfc822 application/x-sql application/x-scala application/x-rust application/x-powershell text/x-diff text/x-patch application/x-patch ' +
      'text/plain text/markdown text/x-java text/x-script.python text/x-python text/x-c text/x-c++ text/x-golang text/html text/x-php application/x-php ' +
      'application/x-httpd-php application/x-httpd-php-source text/x-ruby text/x-sh text/x-bash application/x-bash text/x-zsh text/x-tex text/x-csharp ' +
      'application/json text/x-typescript text/javascript text/x-go text/x-rust text/x-scala text/x-kotlin text/x-swift text/x-lua text/x-r text/x-R ' +
      'text/x-julia text/x-perl text/x-objectivec text/x-objectivec++ text/x-erlang text/x-elixir text/x-haskell text/x-clojure text/x-groovy text/x-dart ' +
      'text/x-awk application/x-awk text/jsx text/tsx text/x-handlebars text/x-mustache text/x-ejs text/x-jinja2 text/x-liquid text/x-erb text/x-twig ' +
      'text/x-pug text/x-jade text/x-tmpl text/x-cmake text/x-dockerfile text/x-gradle text/x-ini text/x-properties text/x-protobuf application/x-protobuf ' +
      'text/x-sql text/x-sass text/x-scss text/x-less text/x-hcl text/x-terraform application/x-terraform text/x-toml application/x-toml application/graphql ' +
      'application/x-graphql text/x-graphql application/x-ndjson application/json5 application/x-json5 text/x-yaml application/toml application/x-yaml ' +
      'application/yaml text/x-astro text/srt application/x-subrip text/x-subrip text/vtt text/x-vcard text/calendar text/csv application/csv text/tsv ' +
      'text/x-iif application/x-iif').split(' ')
    for (const start of ['some words\n', '\xef\xbb\xbf<?xml version="1.0"?>\n', 'From: a\r\nSubject: =?utf-8?B?5Lit?=\r\n']) {
      expect(names.filter((name) => why(`a.${name}`, start, 'application/octet-stream') !== 'text')).toEqual([])
      expect(types.filter((type) => why('download', start, type) !== 'text')).toEqual([])
    }
  })

  it('takes every other kind on that list as what it is, by its name or by its type', () => {
    const old = '\xd0\xcf\x11\xe0', zipped = 'PK\x03\x04'
    for (const name of 'xla xlb xlc xlm xls xlt xlw doc dot pot ppa pps ppt pwz wiz'.split(' ')) expect(why(`a.${name}`, old), name).toBe('oldOffice')
    const byName = { docx: 'word', xlsx: 'sheet', pptx: 'slides', odt: 'openDocument', pages: 'iwork', key: 'iwork' }
    const office = 'application/vnd.openxmlformats-officedocument', byType = {
      [`${office}.wordprocessingml.document`]: 'word', [`${office}.spreadsheetml.sheet`]: 'sheet', [`${office}.presentationml.presentation`]: 'slides',
      'application/vnd.oasis.opendocument.text': 'openDocument', 'application/vnd.apple.pages': 'iwork', 'application/vnd.apple.keynote': 'iwork', 'application/vnd.apple.iwork': 'iwork',
    }
    expect(Object.fromEntries(Object.keys(byName).map((name) => [name, why(`a.${name}`, zipped)]))).toEqual(byName)
    expect(Object.fromEntries(Object.keys(byType).map((type) => [type, why('download', zipped, type)]))).toEqual(byType)
  })

  it('says of a file of Office from before 1997 that it is too old, whatever its name, and reads a table that only lacks the container', () => {
    const starts = ['\x09\0\x04\0', '\x09\x02\x06\0', '\x09\x04\x06\0\0\0\x10\0', '\xdb\xa5-\0\0\0', '\x9b\xa5!\0', '1\xbe\0\0', '\xfe7\0#', '\xfe4\0\0']
    for (const start of starts) expect(why('a.xlw', start), JSON.stringify(start)).toBe('no: oldOffice')
    for (const start of ['\x09\x08\x10\0\0\x06', '\x09\x08\x08\0\0\x05']) expect(why('Excel.xlb', start)).toBe('oldOffice')
  })

  it('says of a recording that it is one, also when it is in the container of a video', () => {
    for (const start of ['ID3\x04\0\0\0', '\xff\xfb\x90\x64', '\xff\xf1\x50', 'RIFF\x10\0\0\0WAVEfmt ', 'OggS\0\x02', 'fLaC\0\0', '\0\0\0\x20ftypM4A ']) expect(why('a', start), start).toBe('no: sound')
    for (const start of ['\0\0\0\x20ftypisom', '\x1aE\xdf\xa3\x01', '#!AMR\n\x04\0']) expect(why('memo', start, 'audio/mp4'), start).toBe('no: sound')
    expect(why('film.ogv', 'OggS\0\x02', 'video/ogg')).toBe('video')
  })

  it('says of a file of Google Drive that it is only a link, and whether the document behind it can be downloaded as one', () => {
    for (const start of ['{"doc_id": "x"}', '']) {
      for (const name of ['lesson.gdoc', 'marks.gsheet', 'Talk.GSLIDES', 'a.gdraw']) expect(why(name, start), name).toBe('no: google')
      for (const name of ['form', 'map', 'site', 'jam', 'script', 'link', 'vid']) expect(why(`a.g${name}`, start), name).toBe('no: googleLink')
    }
  })

  it('says that an empty file is empty', () => {
    expect(why('a.txt', '')).toBe('no: empty')
  })
})
