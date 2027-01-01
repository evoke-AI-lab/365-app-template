/** The code pages of Windows, and the older one of the Mac, that have another name in a browser. */
const NAMES: Record<number, string> = {
  874: 'windows-874', 932: 'shift_jis', 936: 'gbk', 949: 'euc-kr', 950: 'big5', 1200: 'utf-16le', 10_000: 'macintosh', 32_768: 'macintosh', 65_001: 'utf-8',
}

/** Reads the text of a program from before Unicode, by the number of its code page: 950 in Hong Kong. Western for an unknown one. */
export const decoderOf = (codePage: number): TextDecoder =>
  new TextDecoder(NAMES[codePage] ?? (codePage >= 1250 && codePage <= 1258 ? `windows-${codePage}` : 'windows-1252'))
