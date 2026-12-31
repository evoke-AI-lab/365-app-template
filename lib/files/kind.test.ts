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
    expect(why('IMG_1.HEIC', '\0\0\0\x24ftypheic')).toBe('picture')
    expect(why('IMG_2.MOV', '\0\0\0\x14ftypqt  ')).toBe('video')
    expect(why('clip.mp4', '\0\0\0\x20ftypisom')).toBe('video')
    expect(why('clip.webm', '\x1aE\xdf\xa3\x01')).toBe('video')
  })

  it('tells the Office files apart by name or type, and says why it cannot read some', () => {
    expect(why('報告.docx', 'PK\x03\x04')).toBe('word')
    expect(why('Slides.PPTX', 'PK\x03\x04')).toBe('slides')
    expect(why('download', 'PK\x03\x04', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('sheet')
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

  it('takes what looks like text as text, code and Big5 too, and nothing else', () => {
    expect(why('notes', 'Hello\r\n\tworld')).toBe('text')
    expect(why('main.ts', 'export const a = 1\n', 'video/mp2t')).toBe('text')
    expect(why('big5.csv', '\xa9m\xa6W,\xa4\xc0\xbc\xc6')).toBe('text')
    expect(why('utf16.txt', '\xff\xfeH\0i\0')).toBe('text')
    expect(why('song.mp3', 'ID3\x04\0\0\0', 'audio/mpeg')).toBe('no: unsupported')
    expect(why('song.m4a', '\0\0\0\x20ftypM4A ')).toBe('no: unsupported')
    expect(why('program.exe', 'MZ\x90\0\x03')).toBe('no: unsupported')
    expect(why('drawing.svg', '<svg xmlns="…">', 'image/svg+xml')).toBe('picture')
  })

  it('says that an empty file is empty', () => {
    expect(why('a.txt', '')).toBe('no: empty')
  })
})
