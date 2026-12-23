export type ProxyParseResult =
  { ok: true; value: string } | { ok: false; error: 'invalid-proxy' | 'proxy-credentials' }

/**
 * Normalise an HTTP(S) proxy address for aria2.
 *
 * Credentials are deliberately not accepted inside the URL: SPATE keeps them
 * in separate settings fields so they can be redacted and edited safely.
 */
export function parseProxyUrl(raw: string): ProxyParseResult {
  const input = String(raw ?? '').trim()
  if (!input) return { ok: true, value: '' }

  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `http://${input}`)
  } catch {
    return { ok: false, error: 'invalid-proxy' }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'invalid-proxy' }
  }
  if (!url.hostname) return { ok: false, error: 'invalid-proxy' }
  if (url.username || url.password) return { ok: false, error: 'proxy-credentials' }
  if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
    return { ok: false, error: 'invalid-proxy' }
  }
  return { ok: true, value: `${url.protocol}//${url.host}` }
}
