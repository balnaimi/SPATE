import { describe, it, expect } from 'vitest'
import { formatBytes, formatSpeed, formatEta, percent } from '../src/renderer/src/lib'

describe('formatBytes', () => {
  it('formats zero', () => {
    expect(formatBytes(0)).toBe('0 B')
  })
  it('formats KB and MB', () => {
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
  })
})

describe('formatSpeed', () => {
  it('appends /s', () => {
    expect(formatSpeed(1024)).toBe('1.0 KB/s')
  })
})

describe('formatEta', () => {
  it('returns — without speed', () => {
    expect(formatEta(100, 50, 0)).toBe('—')
  })
  it('formats seconds', () => {
    expect(formatEta(100, 50, 50)).toBe('1s')
  })
})

describe('percent', () => {
  it('formats integer percents without decimals', () => {
    expect(percent(0.5)).toBe('50')
  })
  it('formats fractional percents', () => {
    expect(percent(0.333)).toBe('33.3')
  })
})
