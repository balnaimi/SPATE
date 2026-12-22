import { describe, it, expect } from 'vitest'
import { isRangeSupported } from '../src/main/probe'

describe('isRangeSupported', () => {
  it('treats 206 Partial Content as range-capable', () => {
    expect(isRangeSupported(206, null)).toBe(true)
  })
  it('treats 200 + accept-ranges: bytes as range-capable', () => {
    expect(isRangeSupported(200, 'bytes')).toBe(true)
  })
  it('rejects 200 without byte-range support', () => {
    expect(isRangeSupported(200, null)).toBe(false)
    expect(isRangeSupported(200, 'none')).toBe(false)
  })
  it('rejects error statuses', () => {
    expect(isRangeSupported(404, 'bytes')).toBe(false)
    expect(isRangeSupported(403, null)).toBe(false)
  })
})
