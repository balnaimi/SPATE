let dataDir: string | null = null

export function setDataDir(dir: string): void {
  dataDir = dir
}

export function getDataDir(): string {
  if (!dataDir) {
    throw new Error('Data directory has not been initialized')
  }
  return dataDir
}
