// Matches http(s)/ftp/sftp URLs and magnet URIs (magnet has no `//`), anywhere
// in a string.
export const URL_RE = /(https?|ftp|sftp):\/\/[^\s"'<>]+|magnet:\?[^\s"'<>]+/i

/** Return the first downloadable URL found in `text`, or null. */
export function detectUrl(text: string | null | undefined): string | null {
  if (!text) return null
  const m = String(text).match(URL_RE)
  return m ? m[0] : null
}

/** Extract downloadable URLs from multi-line text (one per line). */
export function extractUrls(text: string | null | undefined): string[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((s) => detectUrl(s))
    .filter((s): s is string => Boolean(s))
}
