import { describe, it, expect, vi } from 'vitest'
import { SpeedScheduler } from '../src/main/scheduler'
import type { SettingsStore } from '../src/main/store'
import type { SchedulerRule } from '../src/shared/types'

function makeScheduler(rules: SchedulerRule[]): SpeedScheduler {
  const settings = {
    get: (key?: string) => {
      if (key === 'scheduler') return rules
      return { scheduler: rules, speedLimitDownload: 0, speedLimitUpload: 0 }
    }
  }
  return new SpeedScheduler(settings as unknown as SettingsStore, {
    ready: false,
    request: async () => 'OK'
  })
}

describe('SpeedScheduler.activeRule', () => {
  it('matches a simple daytime window', () => {
    const s = makeScheduler([
      {
        id: 'day',
        enabled: true,
        from: '08:00',
        to: '23:59',
        speedLimitDownload: 100,
        speedLimitUpload: 0
      }
    ])
    expect(s.activeRule(new Date('2026-01-01T12:00:00'))?.id).toBe('day')
    expect(s.activeRule(new Date('2026-01-01T02:00:00'))).toBeNull()
  })

  it('matches a window that wraps midnight', () => {
    const s = makeScheduler([
      {
        id: 'night',
        enabled: true,
        from: '22:00',
        to: '06:00',
        speedLimitDownload: 500,
        speedLimitUpload: 0
      }
    ])
    expect(s.activeRule(new Date('2026-01-01T23:00:00'))?.id).toBe('night')
    expect(s.activeRule(new Date('2026-01-01T03:00:00'))?.id).toBe('night')
    expect(s.activeRule(new Date('2026-01-01T12:00:00'))).toBeNull()
  })

  it('skips disabled rules', () => {
    const s = makeScheduler([
      {
        id: 'off',
        enabled: false,
        from: '00:00',
        to: '23:59',
        speedLimitDownload: 0,
        speedLimitUpload: 0
      }
    ])
    expect(s.activeRule(new Date('2026-01-01T12:00:00'))).toBeNull()
  })

  it('returns null with no rules', () => {
    expect(makeScheduler([]).activeRule(new Date())).toBeNull()
  })

  it('parses times with toMinutes', () => {
    const s = makeScheduler([])
    expect(s.toMinutes('01:30')).toBe(90)
    expect(s.toMinutes('00:00')).toBe(0)
  })
})

describe('SpeedScheduler.start', () => {
  it('does not create duplicate intervals when started twice', () => {
    const spy = vi.spyOn(globalThis, 'setInterval')
    const s = makeScheduler([])
    s.start()
    s.start()
    expect(spy).toHaveBeenCalledTimes(1)
    s.stop()
    spy.mockRestore()
  })
})
