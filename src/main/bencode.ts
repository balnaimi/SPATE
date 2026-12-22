/** Minimal bencode decoder — just enough to read a .torrent's file list. */

export type BValue = number | Buffer | BValue[] | { [key: string]: BValue }

export function decodeBencode(buf: Buffer): BValue {
  let i = 0

  const parse = (): BValue => {
    if (i >= buf.length) throw new Error('bencode: unexpected end of data')
    const c = buf[i]

    if (c === 0x69) {
      // 'i' <integer> 'e'
      const end = buf.indexOf(0x65, i)
      if (end < 0) throw new Error('bencode: unterminated integer')
      const n = Number(buf.toString('ascii', i + 1, end))
      if (!Number.isFinite(n)) throw new Error('bencode: bad integer')
      i = end + 1
      return n
    }

    if (c === 0x6c) {
      // 'l' ... 'e'
      i++
      const list: BValue[] = []
      while (i < buf.length && buf[i] !== 0x65) list.push(parse())
      if (buf[i] !== 0x65) throw new Error('bencode: unterminated list')
      i++
      return list
    }

    if (c === 0x64) {
      // 'd' ... 'e'
      i++
      const dict: { [key: string]: BValue } = {}
      while (i < buf.length && buf[i] !== 0x65) {
        const key = parse()
        if (!Buffer.isBuffer(key)) throw new Error('bencode: dictionary key is not a string')
        dict[key.toString('utf8')] = parse()
      }
      if (buf[i] !== 0x65) throw new Error('bencode: unterminated dictionary')
      i++
      return dict
    }

    if (c >= 0x30 && c <= 0x39) {
      // <length> ':' <bytes>
      const colon = buf.indexOf(0x3a, i)
      if (colon < 0) throw new Error('bencode: bad string length')
      const len = Number(buf.toString('ascii', i, colon))
      if (!Number.isInteger(len) || len < 0 || colon + 1 + len > buf.length) {
        throw new Error('bencode: bad string')
      }
      const value = buf.subarray(colon + 1, colon + 1 + len)
      i = colon + 1 + len
      return value
    }

    throw new Error('bencode: unexpected byte')
  }

  const value = parse()
  if (i !== buf.length) throw new Error('bencode: trailing data')
  return value
}
