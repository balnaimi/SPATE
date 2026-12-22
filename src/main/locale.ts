import type { Language } from '../shared/types'
import en from '../locales/en.json'
import ar from '../locales/ar.json'

const STRINGS: Record<Language, unknown> = { en, ar }

function lookup(source: unknown, key: string): string | undefined {
  let node = source
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object' || !(part in node)) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' ? node : undefined
}

/**
 * Translate a main-process string (tray menu, notifications). The English
 * locale is the fallback, and the key itself is the final fallback so a
 * missing translation can never blank out a menu item.
 */
export function tr(lang: Language, key: string): string {
  return lookup(STRINGS[lang], key) ?? lookup(STRINGS.en, key) ?? key
}
