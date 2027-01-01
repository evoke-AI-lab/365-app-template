import { strToU8, zipSync } from 'fflate'
import { expect, it, vi } from 'vitest'
import { shownBy } from './number-format'
import { readOffice } from './office'

// The real one, which counts how often it is asked.
vi.mock('./number-format', async (importOriginal) => {
  const real = await importOriginal<typeof import('./number-format')>()
  return { ...real, shownBy: vi.fn(real.shownBy) }
})

it('a number format is looked at when a cell has it, once for all of its cells, and never when none has', () => {
  const ids = Array.from({ length: 300 }, (_, n) => 164 + n)
  const parts = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="S" r:id="a"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/styles.xml': `<styleSheet><numFmts>${ids.map((id) => `<numFmt numFmtId="${id}" formatCode="yyyy"/>`).join('')}</numFmts>` +
      `<cellXfs>${ids.map((id) => `<xf numFmtId="${id}"/>`).join('')}<xf numFmtId="14"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${[7, 7, 7, 300, 301].map((style) => `<row><c s="${style}"><v>46387</v></c></row>`).join('')}</sheetData></worksheet>`,
  }
  const { sections } = readOffice('sheet', zipSync(Object.fromEntries(Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)]))))
  expect(sections).toEqual([{ name: 'sheet "S"', contents: [{ text: '\tA\n1\t2026\n2\t2026\n3\t2026\n4\t2026-12-31\n5\t46387' }] }])
  expect(shownBy).toHaveBeenCalledTimes(1)
})
