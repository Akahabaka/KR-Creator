// 图片处理：解码、缩放、裁切、换色。用 resvg 解码和绘制矢量图，用 pngjs 编码。
import { readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { Resvg } from '@resvg/resvg-js'
import { PNG } from 'pngjs'

export interface Bitmap {
  width: number
  height: number
  /** RGBA，未预乘。 */
  data: Uint8Array
}

let fontFiles: string[] = []
export const setFonts = (dir: string) => (fontFiles = ['Medium', 'Black'].map((w) => join(dir, `NotoSansSC-${w}.ttf`)))

export function drawSvg(svg: string): Bitmap {
  const r = new Resvg(svg, {
    font: { fontFiles: svg.includes('<text') ? fontFiles : [], loadSystemFonts: false, defaultFontFamily: 'Noto Sans SC Medium' },
    imageRendering: 0,
  }).render()
  const data = new Uint8Array(r.pixels)
  // resvg 输出预乘过的颜色，PNG 要未预乘的
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]
    if (a > 0 && a < 255) for (let k = 0; k < 3; k++) data[i + k] = Math.min(255, Math.round((data[i + k] * 255) / a))
  }
  return { width: r.width, height: r.height, data }
}

export const readPng = (buf: Buffer): Bitmap => PNG.sync.read(buf) as Bitmap
const chunk = (type: string, body: Uint8Array): Buffer => {
  const out = Buffer.alloc(body.length + 12)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  out.set(body, 8)
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8)
  return out
}
/** 编码成 PNG。每行只在“和上一行相减”“和左边相减”里挑小的，比逐行试五种快得多。 */
export function writePng(b: Bitmap): Buffer {
  const { width, height, data } = b
  const n = width * 4
  const raw = Buffer.alloc((n + 1) * height)
  for (let y = 0; y < height; y++) {
    const from = y * n
    const to = y * (n + 1)
    let up = 0
    let left = 0
    for (let i = 0; i < n; i++) {
      const v = data[from + i]
      const u = (v - (y ? data[from + i - n] : 0)) & 255
      const l = (v - (i > 3 ? data[from + i - 4] : 0)) & 255
      up += u < 128 ? u : 256 - u
      left += l < 128 ? l : 256 - l
    }
    const useUp = up <= left
    raw[to] = useUp ? 2 : 1
    for (let i = 0; i < n; i++) raw[to + 1 + i] = data[from + i] - (useUp ? (y ? data[from + i - n] : 0) : i > 3 ? data[from + i - 4] : 0)
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(width, 0)
  head.writeUInt32BE(height, 4)
  head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 2 })), chunk('IEND', new Uint8Array(0))])
}

/** 从文件头读出图片尺寸。 */
export function imageSize(buf: Buffer): { width: number; height: number; mime: string } {
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), mime: 'image/png' }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    for (let i = 2; i < buf.length - 9; ) {
      if (buf[i] !== 0xff) {
        i++
        continue
      }
      const m = buf[i + 1]
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), mime: 'image/jpeg' }
      i += m === 0xff ? 1 : m >= 0xd0 && m <= 0xd9 ? 2 : 2 + buf.readUInt16BE(i + 2)
    }
  }
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    const kind = buf.toString('latin1', 12, 16)
    const mime = 'image/webp'
    if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3), mime }
    if (kind === 'VP8L') {
      const v = buf.readUInt32LE(21)
      return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff), mime }
    }
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff, mime }
  }
  throw new Error('认不出这种图片，请换成 PNG、JPG 或 WebP')
}

/** 去掉图片里和画面无关的信息：拍摄地点、相机、AI 作图的提示词。给别人的副本用。 */
export function withoutMeta(buf: Buffer): Buffer {
  const keep: Buffer[] = []
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
    keep.push(buf.subarray(0, 8))
    for (let i = 8; i + 12 <= buf.length; ) {
      const end = i + 12 + buf.readUInt32BE(i)
      if (!['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'].includes(buf.toString('latin1', i + 4, i + 8))) keep.push(buf.subarray(i, end))
      i = end
    }
    return Buffer.concat(keep)
  }
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf
  keep.push(buf.subarray(0, 2))
  let i = 2
  for (; i + 4 <= buf.length && buf[i] === 0xff && buf[i + 1] !== 0xda; ) {
    const end = i + 2 + buf.readUInt16BE(i + 2)
    if (![0xe1, 0xed, 0xfe].includes(buf[i + 1])) keep.push(buf.subarray(i, end))
    i = end
  }
  return Buffer.concat([...keep, buf.subarray(i)])
}

/** JPG 是不是带着“看的时候要转一下”的标记，手机竖着拍的常有。 */
export function turned(buf: Buffer): boolean {
  const at = buf.subarray(0, 65536).indexOf('Exif\0\0', 0, 'latin1')
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || at < 0) return false
  const t = buf.subarray(at + 6)
  const little = t.toString('latin1', 0, 2) === 'II'
  const u16 = (i: number) => (i + 2 > t.length ? 0 : little ? t.readUInt16LE(i) : t.readUInt16BE(i))
  const first = t.length < 8 ? 0 : little ? t.readUInt32LE(4) : t.readUInt32BE(4)
  for (let n = 0; n < u16(first); n++) if (u16(first + 2 + n * 12) === 0x0112) return u16(first + 10 + n * 12) > 1
  return false
}

export function readImage(file: string): Bitmap {
  const buf = readFileSync(file)
  if (extname(file).toLowerCase() === '.png') {
    try {
      return readPng(buf)
    } catch {
      // 少见的 PNG 变体交给 resvg
    }
  }
  const { width, height, mime } = imageSize(buf)
  return drawSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}"><image width="${width}" height="${height}" xlink:href="data:${mime};base64,${buf.toString('base64')}"/></svg>`,
  )
}

/** 把 src 缩放后画到 W×H 的透明画布上，图片占据 (x, y, w, h)。缩小时按面积平均，放大时双线性。 */
export function place(src: Bitmap, W: number, H: number, x: number, y: number, w: number, h: number): Bitmap {
  const out = new Uint8Array(W * H * 4)
  const axis = (n: number, off: number, size: number, from: number) => {
    const ratio = from / size
    return Array.from({ length: n }, (_, i) => {
      const a = (i - off) * ratio
      const b = a + ratio
      if (b <= 0 || a >= from) return null
      const spans: [number, number][] = []
      if (ratio >= 1) {
        for (let s = Math.max(0, Math.floor(a)); s < Math.min(from, Math.ceil(b)); s++) {
          const weight = Math.min(b, s + 1) - Math.max(a, s)
          if (weight > 1e-6) spans.push([s, weight])
        }
      } else {
        const c = (a + b) / 2 - 0.5
        const s = Math.floor(c)
        const t = c - s
        spans.push([Math.min(from - 1, Math.max(0, s)), 1 - t], [Math.min(from - 1, Math.max(0, s + 1)), t])
      }
      return spans
    })
  }
  const xs = axis(W, x, w, src.width)
  const ys = axis(H, y, h, src.height)
  // 先横后竖，中间结果用预乘颜色
  const rows = new Map<number, Float32Array>()
  const row = (sy: number) => {
    let r = rows.get(sy)
    if (r) return r
    r = new Float32Array(W * 4)
    for (let i = 0; i < W; i++) {
      const sp = xs[i]
      if (!sp) continue
      let R = 0, G = 0, B = 0, A = 0, T = 0
      for (const [sx, k] of sp) {
        const p = (sy * src.width + sx) * 4
        const a = src.data[p + 3] * k
        R += src.data[p] * a
        G += src.data[p + 1] * a
        B += src.data[p + 2] * a
        A += a
        T += k
      }
      r[i * 4] = R / T
      r[i * 4 + 1] = G / T
      r[i * 4 + 2] = B / T
      r[i * 4 + 3] = A / T
    }
    rows.set(sy, r)
    return r
  }
  for (let j = 0; j < H; j++) {
    const sp = ys[j]
    if (!sp) continue
    for (const k of rows.keys()) if (k < sp[0][0]) rows.delete(k)
    const got = sp.map(([sy, k]) => [row(sy), k] as const)
    const T = sp.reduce((s, [, k]) => s + k, 0)
    for (let i = 0; i < W; i++) {
      let R = 0, G = 0, B = 0, A = 0
      for (const [r, k] of got) {
        R += r[i * 4] * k
        G += r[i * 4 + 1] * k
        B += r[i * 4 + 2] * k
        A += r[i * 4 + 3] * k
      }
      if (A <= 0) continue
      const p = (j * W + i) * 4
      out[p] = Math.round(R / A)
      out[p + 1] = Math.round(G / A)
      out[p + 2] = Math.round(B / A)
      out[p + 3] = Math.round(A / T)
    }
  }
  return { width: W, height: H, data: out }
}

/** 铺满 W×H，多余部分居中裁掉。 */
export function cover(src: Bitmap, W: number, H: number): Bitmap {
  const s = Math.max(W / src.width, H / src.height)
  const w = src.width * s
  const h = src.height * s
  return place(src, W, H, (W - w) / 2, (H - h) / 2, w, h)
}

/** 不透明内容的范围。 */
export function bounds(b: Bitmap): { x: number; y: number; w: number; h: number } {
  let x0 = b.width, y0 = b.height, x1 = -1, y1 = -1
  for (let y = 0; y < b.height; y++)
    for (let x = 0; x < b.width; x++)
      if (b.data[(y * b.width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        y1 = y
      }
  return x1 < 0 ? { x: 0, y: 0, w: b.width, h: b.height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

export type Rgb = [number, number, number]
export const hex = (s: string): Rgb => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as Rgb
export const toHex = (c: Rgb) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
export const mix = (a: string, b: string, t: number) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t) as Rgb)
const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b

/** 按明暗换色：stops 是 [原来的颜色, 新颜色]。保留明显不属于原配色（紫色系）的像素。 */
export type Ramp = (r: number, g: number, b: number) => Rgb
export function ramp(stops: [Rgb, string][]): Ramp {
  const pts = stops.map(([from, to]) => [lum(...from), hex(to)] as const).sort((p, q) => p[0] - q[0])
  const table = Array.from({ length: 256 }, (_, v) => {
    let i = pts.findIndex((p) => p[0] >= v)
    if (i === 0) return pts[0][1]
    if (i < 0) return pts.at(-1)![1]
    const [l0, c0] = pts[i - 1]
    const [l1, c1] = pts[i]
    const t = l1 === l0 ? 0 : (v - l0) / (l1 - l0)
    return c0.map((x, k) => Math.round(x + (c1[k] - x) * t)) as Rgb
  })
  return (r, g, b) => table[Math.round(lum(r, g, b))]
}
export function recolor(b: Bitmap, map: Ramp): Bitmap {
  const data = new Uint8Array(b.data)
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    const [r, g, bl] = [data[i], data[i + 1], data[i + 2]]
    if (bl < Math.max(r, g) - 24) continue
    const c = map(r, g, bl)
    data[i] = c[0]
    data[i + 1] = c[1]
    data[i + 2] = c[2]
  }
  return { ...b, data }
}

export function fill(b: Bitmap, x: number, y: number, w: number, h: number, c: Rgb) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) b.data.set([...c, 255], (j * b.width + i) * 4)
}

export function fade(b: Bitmap, k: number): Bitmap {
  const data = new Uint8Array(b.data)
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round(data[i] * k)
  return { ...b, data }
}

/** 重复中间一行，把图拉高到 H，上下两头保持原样。 */
export function stretchRows(b: Bitmap, H: number): Bitmap {
  const row = b.width * 4
  const mid = b.height >> 1
  const data = Buffer.alloc(row * H)
  for (let y = 0; y < H; y++) {
    const from = y < mid ? y : y >= H - (b.height - mid) ? y - H + b.height : mid
    data.set(b.data.subarray(from * row, (from + 1) * row), y * row)
  }
  return { ...b, height: H, data }
}
