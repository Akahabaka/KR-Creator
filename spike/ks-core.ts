// M0 原型：KAG/KAGEX 剧本的无损解析器。
// 每个段落保留自己的原文（raw），所有 raw 依次相接必须等于源文件。
// 编辑只替换被改段落的 raw，其余内容一个字节都不动。

export type Encoding = 'utf8' | 'utf8-bom' | 'utf16le-bom'

export interface Tag {
  name: string
  attrs: { name: string; value: string | null }[]
}

export type Segment =
  | { kind: 'blank'; raw: string }
  | { kind: 'comment'; raw: string }
  | { kind: 'label'; raw: string; id: string; title: string | null }
  | { kind: 'tags'; raw: string; tags: Tag[] }
  | { kind: 'line'; raw: string; speaker: string | null; display: string | null; text: string }
  | { kind: 'code'; raw: string; reason: string }

/** 解码文件；无法逐字节还原的文件返回 null，上层应按只读处理。 */
export function decode(buf: Uint8Array): { text: string; encoding: Encoding } | null {
  const tryAs = (encoding: Encoding, skip: number, label: string) => {
    try {
      const text = new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(buf.subarray(skip))
      const back = encode(text, encoding)
      return Buffer.compare(back, buf) === 0 ? { text, encoding } : null
    } catch {
      return null
    }
  }
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return tryAs('utf8-bom', 3, 'utf-8')
  if (buf[0] === 0xff && buf[1] === 0xfe) return tryAs('utf16le-bom', 2, 'utf-16le')
  return tryAs('utf8', 0, 'utf-8')
}

export function encode(text: string, encoding: Encoding): Buffer {
  if (encoding === 'utf8-bom') return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')])
  if (encoding === 'utf16le-bom') return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
  return Buffer.from(text, 'utf8')
}

/** 从 text[pos]（'[' 或 '@' 之后）读一个标签；end 是结束位置，读不懂返回 null。 */
function readTag(text: string, pos: number, closer: ']' | null): { tag: Tag; end: number } | null {
  const isEnd = (i: number) => i >= text.length || (closer !== null && text[i] === closer)
  const skip = (i: number) => {
    while (i < text.length && /[ \t]/.test(text[i])) i++
    return i
  }
  const word = (i: number) => {
    const s = i
    while (!isEnd(i) && !/[ \t=]/.test(text[i])) i++
    return { s: text.slice(s, i), i }
  }
  let i = skip(pos)
  const head = word(i)
  if (!head.s) return null
  i = head.i
  const tag: Tag = { name: head.s, attrs: [] }
  for (;;) {
    i = skip(i)
    if (isEnd(i)) {
      if (closer !== null && i >= text.length) return null // 没有闭合
      return { tag, end: closer === null ? i : i + 1 }
    }
    const key = word(i)
    if (!key.s) return null
    i = skip(key.i)
    if (text[i] !== '=') {
      tag.attrs.push({ name: key.s, value: null })
      continue
    }
    i = skip(i + 1)
    let value = ''
    let prefix = ''
    if (text[i] === '&' || text[i] === '%') prefix = text[i++]
    const q = text[i]
    if (q === '"' || q === "'") {
      i++
      while (i < text.length && text[i] !== q) {
        if (text[i] === '`' && i + 1 < text.length) i++ // KAG 的转义符
        value += text[i++]
      }
      if (i >= text.length) return null
      i++
    } else {
      while (!isEnd(i) && !/[ \t]/.test(text[i])) {
        if (text[i] === '`' && i + 1 < text.length) i++
        value += text[i++]
      }
    }
    tag.attrs.push({ name: key.s, value: prefix + value })
  }
}

/** 整行是否只由标签构成。 */
function readTagsOnly(body: string): Tag[] | null {
  if (body[0] === '@') {
    const t = readTag(body, 1, null)
    return t ? [t.tag] : null
  }
  const tags: Tag[] = []
  let i = 0
  while (i < body.length) {
    if (/[ \t]/.test(body[i])) {
      i++
      continue
    }
    if (body[i] !== '[' || body[i + 1] === '[') return null
    const t = readTag(body, i + 1, ']')
    if (!t) return null
    tags.push(t.tag)
    i = t.end
  }
  return tags.length ? tags : null
}

/** 行内每个标签都能读懂吗（[[ 是字面的 [）。 */
function inlineTagsOk(body: string): boolean {
  for (let i = 0; i < body.length; ) {
    if (body[i] !== '[') i++
    else if (body[i + 1] === '[') i += 2
    else {
      const t = readTag(body, i + 1, ']')
      if (!t) return false
      i = t.end
    }
  }
  return true
}

// 这些标签到它的结束标签之间不是剧本，整块作为代码卡片。
const BLOCKS: Record<string, string> = { iscript: 'endscript', macro: 'endmacro' }

export function parse(text: string): Segment[] {
  const lines = text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
  const out: Segment[] = []
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n]
    const body = raw.replace(/[\r\n]+$/, '').replace(/^\t+/, '')
    if (!body.trim()) {
      out.push({ kind: 'blank', raw })
      continue
    }
    if (body[0] === ';') {
      out.push({ kind: 'comment', raw })
      continue
    }
    if (body[0] === '*') {
      const bar = body.indexOf('|')
      out.push({
        kind: 'label',
        raw,
        id: bar < 0 ? body : body.slice(0, bar),
        title: bar < 0 ? null : body.slice(bar + 1),
      })
      continue
    }
    const tags = readTagsOnly(body)
    const opener = tags?.find((t) => t.name in BLOCKS)
    if (opener) {
      const close = new RegExp(`(?:\\[|^\\t*@)\\s*${BLOCKS[opener.name]}\\b`)
      let block = raw
      while (!close.test(lines[n]) && n + 1 < lines.length) block += lines[++n]
      out.push({ kind: 'code', raw: block, reason: opener.name })
      continue
    }
    if (tags) {
      out.push({ kind: 'tags', raw, tags })
      continue
    }
    if (body[0] === '@' || !inlineTagsOk(body)) {
      out.push({ kind: 'code', raw, reason: '语法未识别' })
      continue
    }
    const m = /^【([^】/]*)(?:\/([^】]*))?】([\s\S]*)$/.exec(body)
    out.push({
      kind: 'line',
      raw,
      speaker: m ? m[1] : null,
      display: m ? (m[2] ?? null) : null,
      text: m ? m[3] : body,
    })
  }
  return out
}

export const print = (segs: Segment[]): string => segs.map((s) => s.raw).join('')

/** 改一句台词：只换正文，保留缩进、说话人写法和换行符。 */
export function setLineText(seg: Segment, text: string): Segment {
  if (seg.kind !== 'line') throw new Error('只有台词段落可以改正文')
  const eol = /[\r\n]*$/.exec(seg.raw)![0]
  const head = seg.raw.slice(0, seg.raw.length - eol.length - seg.text.length)
  return { ...seg, raw: head + text + eol, text }
}
