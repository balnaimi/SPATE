import { describe, expect, it } from 'vitest'
import { credentialOptions } from '../src/renderer/src/credentials'

describe('credentialOptions', () => {
  it('maps username and password to HTTP and FTP/SFTP options', () => {
    expect(credentialOptions({ username: ' alice ', password: 's3cret', privateKey: '' })).toEqual({
      'http-user': 'alice',
      'ftp-user': 'alice',
      'http-passwd': 's3cret',
      'ftp-passwd': 's3cret'
    })
  })

  it('accepts an SFTP private key on its own', () => {
    expect(
      credentialOptions({
        username: '',
        password: '',
        privateKey: ' /home/u/.ssh/id_ed25519 '
      })
    ).toEqual({ 'private-key': '/home/u/.ssh/id_ed25519' })
  })

  it('returns no options when nothing was provided', () => {
    expect(credentialOptions({ username: ' ', password: '', privateKey: '  ' })).toEqual({})
  })
})
