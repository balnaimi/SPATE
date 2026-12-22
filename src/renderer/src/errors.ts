/** aria2 error/exit codes -> locale key (aria2c manual, "EXIT STATUS"). */
const CODE_NAMES: Record<number, string> = {
  1: 'unknown',
  2: 'timeout',
  3: 'notFound',
  4: 'notFoundMax',
  5: 'tooSlow',
  6: 'network',
  7: 'unfinished',
  8: 'noResume',
  9: 'noSpace',
  10: 'pieceLength',
  11: 'duplicate',
  12: 'duplicateInfoHash',
  13: 'fileExists',
  14: 'renameFailed',
  15: 'openFailed',
  16: 'createFailed',
  17: 'ioError',
  18: 'mkdirFailed',
  19: 'dnsFailed',
  20: 'metalinkParse',
  21: 'ftpFailed',
  22: 'httpBadHeader',
  23: 'tooManyRedirects',
  24: 'authFailed',
  25: 'bencodeParse',
  26: 'torrentBroken',
  27: 'badMagnet',
  28: 'badOption',
  29: 'serverUnavailable',
  30: 'rpcParse',
  32: 'checksumFailed'
}

/** Locale key describing an aria2 error code, falling back to a generic message. */
export function aria2ErrorKey(code: number | string | undefined | null): string {
  const value = Number(code)
  const name = Number.isFinite(value) ? CODE_NAMES[value] : undefined
  return name ? `errors.codes.${name}` : 'errors.generic'
}
