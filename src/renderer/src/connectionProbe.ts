export interface ProbeSummary {
  supportsRanges: boolean
  error: string | null
}

/**
 * Only force a single connection when a successful probe proves the server
 * lacks range support. A failed probe (offline host, a local/LAN address the
 * SSRF guard blocks, or an aborted request) says nothing about ranges, so the
 * configured defaults stay in place.
 */
export function probeConnectionOverrides(probe: ProbeSummary): Record<string, string> {
  if (probe.error || probe.supportsRanges) return {}
  return { 'max-connection-per-server': '1', split: '1' }
}
