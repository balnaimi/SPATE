import type { ThemePreference } from '../../shared/types'

export const THEME_STORAGE_KEY = 'spate.theme'

export function readStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') return value
  } catch {
    /* storage unavailable */
  }
  return 'system'
}

export function systemPrefersDark(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  } catch {
    return false
  }
}

export function resolveDark(theme: ThemePreference, systemDark: boolean): boolean {
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return systemDark
}

/** Apply the resolved theme to the document root before React paints. */
export function applyThemeClass(dark: boolean): void {
  document.documentElement.classList.toggle('dark', dark)
}
