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

  it('takes every kind of text on the list of the AI provider as text, whatever type a browser gives it', () => {
    const texts: [name: string, type: string, start: string][] = [
      ['a.txt', 'text/plain', 'ID3 is a tag of music files'], ['a.md', '', '# Title'], ['a.json', 'application/json', '{"a": 1}'], ['a.html', 'text/html', '<!doctype html>'],
      ['a.xml', 'text/xml', '<?xml version="1.0"?>'], ['a.eml', 'message/rfc822', 'From: a\r\nSubject: =?utf-8?B?5Lit?=\r\n'], ['a.mht', 'multipart/related', 'MIME-Version: 1.0\r\n'],
      ['a.ics', 'text/calendar', 'BEGIN:VCALENDAR\r\n'], ['a.vcf', 'text/vcard', 'BEGIN:VCARD\r\n'], ['a.srt', 'application/x-subrip', '1\r\n00:00:01,000 --> 00:00:02,000\r\n'],
      ['a.vtt', 'text/vtt', 'WEBVTT\n\n'], ['a.csv', 'text/csv', '\xef\xbb\xbfa,b\r\n'], ['a.tsv', 'text/tab-separated-values', 'a\tb\r\n'], ['a.iif', '', '!TRNS\tTRNSID\r\n'],
      ['a.py', 'text/x-python-script', 'import re\n'], ['a.sh', '', '#!/bin/sh\n'], ['a.tex', '', '\\documentclass{article}'], ['a.m3u', 'audio/x-mpegurl', '#EXTM3U\n'],
    ]
    for (const [name, type, start] of texts) expect(why(name, start, type), name).toBe('text')
  })

  it('says of a recording that it is one, also when it is in the container of a video', () => {
    for (const start of ['ID3\x04\0\0\0', '\xff\xfb\x90\x64', '\xff\xf1\x50', 'RIFF\x10\0\0\0WAVEfmt ', 'OggS\0\x02', 'fLaC\0\0', '\0\0\0\x20ftypM4A ']) expect(why('a', start), start).toBe('no: sound')
    for (const start of ['\0\0\0\x20ftypisom', '\x1aE\xdf\xa3\x01', '#!AMR\n\x04\0']) expect(why('memo', start, 'audio/mp4'), start).toBe('no: sound')
    expect(why('film.ogv', 'OggS\0\x02', 'video/ogg')).toBe('video')
  })

  it('says of a file of Google Drive that it is only a link', () => {
    for (const name of ['lesson.gdoc', 'marks.gsheet', 'Talk.GSLIDES', 'a.gdraw', 'a.gform']) expect(why(name, '{"doc_id": "x"}'), name).toBe('no: google')
  })

  it('says that an empty file is empty', () => {
    expect(why('a.txt', '')).toBe('no: empty')
  })
})
