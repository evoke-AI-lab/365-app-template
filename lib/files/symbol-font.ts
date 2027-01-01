/** What the AI gets in the place of a symbol whose font has a picture there that no letter stands for. It is told that there is one. */
export const NO_LETTER = '\ufffd'

/** Fonts that have pictures in the places of letters. */
const OF_PICTURES = /^(symbol|wingdings( [23])?|webdings|marlett|zapf ?dingbats|monotype sorts)\b/i
/** The font Symbol from 0x20 and from 0xa0 on, as Adobe lists it: https://www.unicode.org/Public/MAPPINGS/VENDORS/ADOBE/symbol.txt */
const SYMBOL_20 = ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼'
const SYMBOL_A0 = '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪\ufffd〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭'
/** Those of Wingdings that a teacher uses: ticks and crosses, boxes, faces, arrows and the points of a list. */
const WINGDINGS = new Map([
  [0x4a, '☺'], [0x4c, '☹'], [0x6c, '●'], [0x6e, '■'], [0x6f, '□'], [0x71, '❑'], [0x75, '◆'], [0xa7, '▪'], [0xa8, '◻'], [0xd8, '➢'], [0xdf, '←'], [0xe0, '→'], [0xe1, '↑'], [0xe2, '↓'],
  [0xfb, '✗'], [0xfc, '✓'], [0xfd, '☒'], [0xfe, '☑'],
])
/** Where Windows has the characters of such a font in Unicode, which leaves this place to everybody. */
const PRIVATE = 0xf000, IN_PRIVATE = /[\uf020-\uf0ff]/g

export const isPictureFont = (font: string): boolean => OF_PICTURES.test(font)

/** The character that a font shows for a number. */
export function symbolOf(font: string, number: number): string {
  const place = number >= PRIVATE && number <= PRIVATE + 0xff ? number - PRIVATE : number
  if (!isPictureFont(font)) return place === number ? String.fromCharCode(number) : NO_LETTER
  if (place < 0x20 || place > 0xff) return String.fromCharCode(number) // it is no place in the font, and another one shows it
  if (/^symbol/i.test(font)) return SYMBOL_20[place - 0x20] ?? SYMBOL_A0[place - 0xa0] ?? NO_LETTER
  return (/^wingdings$/i.test(font) ? WINGDINGS.get(place) : undefined) ?? (place === 0x20 ? ' ' : NO_LETTER)
}

/** A text in a font, with what the font shows. */
export const inFont = (font: string, text: string): string => (isPictureFont(font) ? text.replace(/[^]/g, (c) => symbolOf(font, c.charCodeAt(0))) : text)

/** A text whose font nobody knows any more, without the characters that only the font could explain. */
export const withoutPrivate = (text: string): string => text.replace(IN_PRIVATE, NO_LETTER)

/** What a field shows that Word has for a symbol, such as `SYMBOL 87 \f "Symbol" \s 12`. Empty for every other field. */
export function symbolOfField(code: string): string {
  const [, number, more] = /^\s*SYMBOL\s+(0x[\da-f]+|\d+)([^]*)$/i.exec(code) ?? []
  return number ? symbolOf(/\\f\s*"([^"]*)"/i.exec(more)?.[1] ?? 'Symbol', Number(number)) : ''
}
