export type ShortcutAction = 'new-download' | 'search' | 'settings'

export interface ShortcutEvent {
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  code: string
  repeat?: boolean
}

export interface ShortcutContext {
  page: 'downloads' | 'settings'
  engineReady: boolean
  modalOpen: boolean
}

/**
 * Map a keyboard event to an app command. Physical key codes keep the
 * shortcuts working on Arabic and other non-Latin keyboard layouts.
 */
export function shortcutAction(
  event: ShortcutEvent,
  context: ShortcutContext
): ShortcutAction | null {
  if (context.modalOpen || event.altKey || event.shiftKey || event.repeat) return null
  if (!event.ctrlKey && !event.metaKey) return null
  if (event.code === 'KeyN') return context.engineReady ? 'new-download' : null
  if (event.code === 'KeyF') return context.page === 'downloads' ? 'search' : null
  if (event.code === 'Comma') return 'settings'
  return null
}
