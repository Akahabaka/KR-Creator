// 把一串 Opus 数据包装进 Ogg 文件（RFC 7845）。
const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
  return r >>> 0
})
const crc = (b: Uint8Array) => b.reduce((c, x) => ((c << 8) ^ TABLE[((c >>> 24) ^ x) & 255]) >>> 0, 0)

/** packets 都是 20 毫秒一包、48 kHz；samples 是原来声音的采样数，用来裁掉末尾补的空白。 */
export function oggOpus(packets: Uint8Array[], channels: number, samples: number, preSkip = 312): Uint8Array {
  const pages: Uint8Array[] = []
  const page = (list: Uint8Array[], granule: bigint, flags: number) => {
    const lacing = list.flatMap((p) => [...Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255])
    const out = new Uint8Array(27 + lacing.length + list.reduce((n, p) => n + p.length, 0))
    const v = new DataView(out.buffer)
    out.set([0x4f, 0x67, 0x67, 0x53, 0, flags])
    v.setBigInt64(6, granule, true)
    v.setUint32(14, 0x4b52, true)
    v.setUint32(18, pages.length, true)
    out[26] = lacing.length
    out.set(lacing, 27)
    let at = 27 + lacing.length
    for (const p of list) {
      out.set(p, at)
      at += p.length
    }
    v.setUint32(22, crc(out), true)
    pages.push(out)
  }
  const text = (s: string) => new TextEncoder().encode(s)
  const head = new Uint8Array(19)
  head.set(text('OpusHead'))
  head.set([1, channels], 8)
  new DataView(head.buffer).setUint16(10, preSkip, true)
  new DataView(head.buffer).setUint32(12, 48000, true)
  page([head], 0n, 2)
  const vendor = text('KR Creator')
  const tags = new Uint8Array(16 + vendor.length)
  tags.set(text('OpusTags'))
  tags[8] = vendor.length
  tags.set(vendor, 12)
  page([tags], 0n, 0)
  // 每页放一秒，页内的长度表不能超过 255 格
  for (let i = 0; i < packets.length; ) {
    const list: Uint8Array[] = []
    let cells = 0
    while (i < packets.length && list.length < 50 && cells + Math.floor(packets[i].length / 255) + 1 <= 255) {
      cells += Math.floor(packets[i].length / 255) + 1
      list.push(packets[i++])
    }
    const last = i >= packets.length
    page(list, BigInt(last ? Math.min(i * 960, samples + preSkip) : i * 960), last ? 4 : 0)
  }
  const all = new Uint8Array(pages.reduce((n, p) => n + p.length, 0))
  pages.reduce((at, p) => (all.set(p, at), at + p.length), 0)
  return all
}
