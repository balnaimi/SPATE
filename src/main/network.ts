import type { Settings } from '../shared/types'
import type { Aria2Manager } from './aria2'
import type { SettingsStore } from './store'

export function networkGlobalOptions(settings: Settings): Record<string, string> {
  return {
    'all-proxy': settings.proxy || '',
    'all-proxy-user': settings.proxyUser || '',
    'all-proxy-passwd': settings.proxyPass || '',
    'no-proxy': settings.noProxy || '',
    'user-agent': settings.userAgent || ''
  }
}

export function networkEngineArgs(settings: Settings): string[] {
  const args: string[] = []
  if (settings.proxy) {
    args.push(`--all-proxy=${settings.proxy}`)
    if (settings.proxyUser) args.push(`--all-proxy-user=${settings.proxyUser}`)
    if (settings.proxyPass) args.push(`--all-proxy-passwd=${settings.proxyPass}`)
  }
  if (settings.noProxy) args.push(`--no-proxy=${settings.noProxy}`)
  if (settings.userAgent) args.push(`--user-agent=${settings.userAgent}`)
  return args
}

/** Push proxy and User-Agent changes to the running engine. */
export async function applyNetworkOptions(
  aria2: Pick<Aria2Manager, 'ready' | 'request'>,
  settings: SettingsStore
): Promise<void> {
  if (!aria2.ready) return
  const current = settings.get()
  let options = networkGlobalOptions(current)
  if (!current.userAgent) {
    // An empty --user-agent sends an empty header. Restore aria2's own
    // identity explicitly instead of leaving the engine without one.
    try {
      const info = (await aria2.request('aria2.getVersion', [])) as { version?: string }
      if (info?.version) options = { ...options, 'user-agent': `aria2/${info.version}` }
    } catch {
      /* keep the empty value if the engine cannot tell us its version */
    }
  }
  await aria2.request('aria2.changeGlobalOption', [options])
}
