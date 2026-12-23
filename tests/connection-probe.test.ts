import { describe, expect, it } from 'vitest'
import { probeConnectionOverrides } from '../src/renderer/src/connectionProbe'

describe('probeConnectionOverrides', () => {
  it('uses one connection only when a successful probe lacks range support', () => {
    expect(probeConnectionOverrides({ supportsRanges: false, error: null })).toEqual({
      'max-connection-per-server': '1',
      split: '1'
    })
  })

  it('keeps the configured defaults when ranges are supported', () => {
    expect(probeConnectionOverrides({ supportsRanges: true, error: null })).toEqual({})
  })

  it('keeps the configured defaults when the probe failed or was blocked', () => {
    expect(probeConnectionOverrides({ supportsRanges: false, error: 'blocked' })).toEqual({})
    expect(probeConnectionOverrides({ supportsRanges: false, error: 'unreachable' })).toEqual({})
  })
})
