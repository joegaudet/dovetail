import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64 } from '../src/index.ts'

describe('base64', () => {
  it('encodes bytes as standard base64', () => {
    expect(toBase64(new Uint8Array([0, 1, 2, 253, 254, 255]))).toBe('AAEC/f7/')
    expect(toBase64(new Uint8Array([]))).toBe('')
  })

  it('decodes what it encodes, also for large updates', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7) % 256)
    expect(fromBase64(toBase64(bytes))).toEqual(bytes)
  })

  it('throws on text that is not base64', () => {
    expect(() => fromBase64('not base64!')).toThrow(/base64/)
  })
})
