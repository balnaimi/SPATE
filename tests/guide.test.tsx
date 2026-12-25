// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import GuidePage from '../src/renderer/src/components/GuidePage'
import { GUIDE_SECTIONS, GUIDE_SHORTCUTS } from '../src/renderer/src/guide'
import i18n from '../src/renderer/src/i18n'
import en from '../src/locales/en.json'
import ar from '../src/locales/ar.json'

function hasKey(node: unknown, path: string): boolean {
  let current: unknown = node
  for (const part of path.split('.')) {
    if (!current || typeof current !== 'object') return false
    current = (current as Record<string, unknown>)[part]
  }
  return typeof current === 'string' && current.trim().length > 0
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
})

describe('GuidePage', () => {
  it('renders every guide section and the contents navigation', () => {
    render(<GuidePage engineReady onOpenAdd={vi.fn()} onOpenSettings={vi.fn()} />)

    expect(screen.getByRole('navigation', { name: 'On this page' })).toBeTruthy()
    for (const section of GUIDE_SECTIONS) {
      expect(screen.getByRole('heading', { name: i18n.t(section.titleKey) })).toBeTruthy()
    }
  })

  it('runs the quick actions and respects the engine state', () => {
    const add = vi.fn()
    const settings = vi.fn()
    render(<GuidePage engineReady onOpenAdd={add} onOpenSettings={settings} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start a download' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }))
    expect(add).toHaveBeenCalledTimes(1)
    expect(settings).toHaveBeenCalledTimes(1)

    cleanup()
    render(<GuidePage engineReady={false} onOpenAdd={vi.fn()} onOpenSettings={vi.fn()} />)
    expect(
      (screen.getByRole('button', { name: 'Start a download' }) as HTMLButtonElement).disabled
    ).toBe(true)
  })

  it('shows the keyboard shortcut table', () => {
    render(<GuidePage engineReady onOpenAdd={vi.fn()} onOpenSettings={vi.fn()} />)
    for (const shortcut of GUIDE_SHORTCUTS) {
      expect(screen.getAllByText(i18n.t(shortcut.labelKey)).length).toBeGreaterThan(0)
    }
  })
})

describe('guide translations', () => {
  it('has every guide key in both locales', () => {
    for (const locale of [en, ar]) {
      for (const section of GUIDE_SECTIONS) {
        expect(hasKey(locale, section.titleKey), section.titleKey).toBe(true)
        expect(hasKey(locale, section.leadKey), section.leadKey).toBe(true)
        for (const key of [...(section.stepKeys ?? []), ...(section.bulletKeys ?? [])]) {
          expect(hasKey(locale, key), key).toBe(true)
        }
        if (section.tipKey) expect(hasKey(locale, section.tipKey), section.tipKey).toBe(true)
      }
      for (const shortcut of GUIDE_SHORTCUTS) {
        expect(hasKey(locale, shortcut.labelKey), shortcut.labelKey).toBe(true)
      }
      for (const key of [
        'nav.guide',
        'page.guideTitle',
        'page.guideSubtitle',
        'guide.open',
        'guide.contents',
        'guide.hero.eyebrow',
        'guide.hero.title',
        'guide.hero.body',
        'guide.hero.add',
        'guide.hero.settings',
        'settings.about.guide'
      ]) {
        expect(hasKey(locale, key), key).toBe(true)
      }
    }
  })
})
