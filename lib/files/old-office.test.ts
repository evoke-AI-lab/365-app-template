import { describe, expect, it } from 'vitest'
import { compound } from './fixtures'
import { readOldOffice } from './old-office'

describe('a file in the old container', () => {
  it('that is a new Office file has a password, and one that is no Office file at all is not supported', () => {
    const some = new Uint8Array(100)
    expect(() => readOldOffice(compound({ EncryptionInfo: some, EncryptedPackage: some }))).toThrow(expect.objectContaining({ why: 'password' }))
    expect(() => readOldOffice(compound({ '__properties_version1.0': some }))).toThrow(expect.objectContaining({ why: 'unsupported' }))
  })

  it('that PowerPoint 95 made is too old', () => {
    expect(() => readOldOffice(compound({ PP40: new Uint8Array(100) }))).toThrow(expect.objectContaining({ why: 'oldOffice' }))
  })
})
