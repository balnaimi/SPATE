export interface DownloadCredentials {
  username: string
  password: string
  privateKey: string
}

/**
 * Map the optional credential fields to aria2 download options. aria2 uses
 * the ftp-user/ftp-passwd pair for both FTP and SFTP.
 */
export function credentialOptions(credentials: DownloadCredentials): Record<string, string> {
  const options: Record<string, string> = {}
  const username = credentials.username.trim()
  if (username) {
    options['http-user'] = username
    options['ftp-user'] = username
  }
  if (credentials.password) {
    options['http-passwd'] = credentials.password
    options['ftp-passwd'] = credentials.password
  }
  const privateKey = credentials.privateKey.trim()
  if (privateKey) options['private-key'] = privateKey
  return options
}
