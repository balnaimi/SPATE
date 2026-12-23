// Matches http(s)/ftp/sftp URLs and magnet URIs (magnet has no `//`), anywhere
// in a string.
export const URL_RE = /(https?|ftp|sftp):\/\/[^\s"'<>]+|magnet:\?[^\s"'<>]+/i

/** Return the first downloadable URL found in `text`, or null. */
export function detectUrl(text: string | null | undefined): string | null {
  if (!text) return null
  const match = String(text).match(URL_RE)
  return match ? match[0] : null
}

/** Extract downloadable URLs from text. A line may contain prose around the URL. */
export function extractUrls(text: string | null | undefined): string[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => detectUrl(line))
    .filter((url): url is string => Boolean(url))
}
