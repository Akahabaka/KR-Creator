// KAG/KAGEX 剧本的无损解析与改写。
// 原则：每一段都保留自己的原文；全部原文依次相接必须等于源文件；改哪段只换哪段。

export type Encoding = 'utf8' | 'utf8-bom' | 'utf16le-bom'

export interface Attr {
  name: string
  /** null 表示只写了名字，如 [栞 微笑] 里的“微笑”。以 & 或 % 开头的是表达式。 */
  value: string | null
}
export interface Tag {
  name: string
  attrs: Attr[]
}

/** 台词正文的组成：普通文字，或夹在文字里的标签。 */
export type Part = { text: string } | { tag: Tag; raw: string }

export interface ChoiceItem {
  tag: Tag
  /** 这一行原文，含前面的空行和换行符；改动后置空，输出时重新生成。 */
  raw: string | null
}

interface Base {
  /** 段落前面的空行，原样保留。 */
  lead: string
  /** 段落原文，含换行符。 */
  raw: string
}
export type Block = Base &
  (
    | { type: 'line'; speaker: string | null; display: string | null; parts: Part[] }
    | { type: 'tags'; tags: Tag[] }
    | { type: 'choice'; items: ChoiceItem[]; end: string }
    | { type: 'note'; text: string }
    | { type: 'code'; reason: string }
  )
export type BlockType = Block['type']

export interface Scene {
  /** 带星号的标签名，如 *s_7f3a。 */
  id: string
  title: string
  labelRaw: string
  blocks: Block[]
  /** 场景末尾的空行。 */
  tail: string
}

export interface KsDoc {
  /** 第一个场景标签之前的内容。 */
  preamble: string
  scenes: Scene[]
  eol: string
}

// ------------------------------------------------------------------ 编码

/** 无法逐字节还原的文件返回 null，上层应按只读处理。 */
export function decode(buf: Uint8Array): { text: string; encoding: Encoding } | null {
  const attempt = (encoding: Encoding, skip: number, label: string) => {
    try {
      const text = new TextDecoder(label, { fatal: true, ignoreBOM: true }).decode(buf.subarray(skip))
      const back = encode(text, encoding)
      return back.length === buf.length && back.every((b, i) => b === buf[i]) ? { text, encoding } : null
    } catch {
      return null
    }
  }
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return attempt('utf8-bom', 3, 'utf-8')
  if (buf[0] === 0xff && buf[1] === 0xfe) return attempt('utf16le-bom', 2, 'utf-16le')
  return attempt('utf8', 0, 'utf-8')
}

export function encode(text: string, encoding: Encoding): Uint8Array {
  if (encoding === 'utf16le-bom') {
    const out = new Uint8Array(2 + text.length * 2)
    out[0] = 0xff
    out[1] = 0xfe
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      out[2 + i * 2] = c & 0xff
      out[3 + i * 2] = c >> 8
    }
    return out
  }
  const body = new TextEncoder().encode(text)
  if (encoding === 'utf8') return body
  const out = new Uint8Array(3 + body.length)
  out.set([0xef, 0xbb, 0xbf])
  out.set(body, 3)
  return out
}

// ------------------------------------------------------------------ 标签

/** 从 text[pos]（'[' 或 '@' 之后）读一个标签；读不懂返回 null。 */
export function readTag(text: string, pos: number, closer: ']' | null): { tag: Tag; end: number } | null {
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
      if (closer !== null && i >= text.length) return null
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
    const from = i
    if (text[i] === '&' || text[i] === '%') prefix = text[i++]
    const q = text[i]
    if (q === '"' || q === "'") {
      i++
      while (i < text.length && text[i] !== q) {
        if (text[i] === '`' && i + 1 < text.length) i++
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
    // `& 是字面的 &，不是算式
    tag.attrs.push({ name: key.s, value: prefix + (/^["']?`[&%]/.test(text.slice(from, from + 3)) ? plainText(value) : value) })
  }
}

/** 选项文字等写给玩家看的属性：开头的 & 和 % 会被引擎当成算式，换成全角。 */
export const plainText = (s: string) => s.replace(/^[&%]/, (c) => (c === '&' ? '＆' : '％'))

const quote = (v: string) => {
  if (/^[\w*.+\-@]+$/.test(v)) return v
  if (!v.includes('"')) return `"${v.replaceAll('`', '``')}"`
  if (!v.includes("'")) return `'${v.replaceAll('`', '``')}'`
  return `"${v.replaceAll('`', '``').replaceAll('"', '`"')}"`
}

export const formatTag = (t: Tag): string =>
  `[${[t.name, ...t.attrs.map((a) => (a.value === null ? a.name : `${a.name}=${quote(a.value)}`))].join(' ')}]`

export const attr = (t: Tag, name: string): string | undefined => {
  const a = t.attrs.find((x) => x.name === name)
  return a && (a.value ?? '')
}

/** 改一个属性：undefined 删除，null 只写名字，字符串写成 名=值。返回新标签。 */
export function withAttr(t: Tag, name: string, value: string | null | undefined): Tag {
  const i = t.attrs.findIndex((a) => a.name === name)
  if (value === undefined) return { ...t, attrs: t.attrs.filter((_, k) => k !== i) }
  const a = { name, value }
  return { ...t, attrs: i < 0 ? [...t.attrs, a] : t.attrs.with(i, a) }
}

/** 整行是否只由标签构成。 */
export function readTagsOnly(body: string): Tag[] | null {
  if (body[0] === '@') {
    const t = readTag(body, 1, null)
    return t ? [t.tag] : null
  }
  const tags: Tag[] = []
  for (let i = 0; i < body.length; ) {
    if (/[ \t]/.test(body[i])) i++
    else if (body[i] !== '[' || body[i + 1] === '[') return null
    else {
      const t = readTag(body, i + 1, ']')
      if (!t) return null
      tags.push(t.tag)
      i = t.end
    }
  }
  return tags.length ? tags : null
}

/** 拆开正文里的文字与标签；[[ 是字面的 [。读不懂返回 null。 */
export function readParts(body: string): Part[] | null {
  const parts: Part[] = []
  let text = ''
  const flush = () => {
    if (text) parts.push({ text })
    text = ''
  }
  for (let i = 0; i < body.length; ) {
    if (body[i] !== '[') text += body[i++]
    else if (body[i + 1] === '[') {
      text += '['
      i += 2
    } else {
      const t = readTag(body, i + 1, ']')
      if (!t) return null
      flush()
      parts.push({ tag: t.tag, raw: body.slice(i, t.end) })
      i = t.end
    }
  }
  flush()
  return parts
}

// ------------------------------------------------------------------ 解析

const BLOCK_TAGS: Record<string, string> = { iscript: 'endscript', macro: 'endmacro' }
const splitLines = (text: string) => text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []
const bodyOf = (raw: string) => raw.replace(/[\r\n]+$/, '').replace(/^\t+/, '')

/** 把一段源码切成段落（不处理场景标签）。返回段落和末尾的空行。 */
export function parseBlocks(text: string): { blocks: Block[]; tail: string } {
  const lines = splitLines(text)
  const flat: Block[] = []
  let lead = ''
  for (let n = 0; n < lines.length; n++) {
    const raw = lines[n]
    const body = bodyOf(raw)
    const push = (b: Block) => {
      flat.push(b)
      lead = ''
    }
    if (!body.trim()) {
      lead += raw
      continue
    }
    if (body[0] === ';') {
      push({ type: 'note', lead, raw, text: body.slice(1).trim() })
      continue
    }
    if (body[0] === '*') {
      push({ type: 'code', lead, raw, reason: '位置标记' })
      continue
    }
    const tags = readTagsOnly(body)
    const opener = tags?.find((t) => t.name in BLOCK_TAGS)
    if (opener) {
      const close = new RegExp(`(?:\\[|^\\t*@)\\s*${BLOCK_TAGS[opener.name]}\\b`)
      let block = raw
      while (!close.test(lines[n]) && n + 1 < lines.length) block += lines[++n]
      push({ type: 'code', lead, raw: block, reason: opener.name === 'macro' ? '自定义指令' : '脚本' })
      continue
    }
    if (tags) {
      push({ type: 'tags', lead, raw, tags })
      continue
    }
    const m = /^【([^】/]*)(?:\/([^】]*))?】([\s\S]*)$/.exec(body)
    const parts = body[0] === '@' ? null : readParts(m ? m[3] : body)
    if (!parts) {
      push({ type: 'code', lead, raw, reason: '没看懂的写法' })
      continue
    }
    push({ type: 'line', lead, raw, speaker: m ? m[1] : null, display: m ? (m[2] ?? null) : null, parts })
  }
  return { blocks: groupChoices(flat), tail: lead }
}

/** 连续的 [seladd] 加一个 [select] 合成一个“选项”段落。 */
function groupChoices(flat: Block[]): Block[] {
  const only = (b: Block | undefined, name: string) => b?.type === 'tags' && b.tags.length === 1 && b.tags[0].name === name
  const out: Block[] = []
  for (let i = 0; i < flat.length; i++) {
    let j = i
    while (only(flat[j], 'seladd')) j++
    if (j === i || !only(flat[j], 'select')) {
      out.push(flat[i])
      continue
    }
    const items = flat.slice(i, j).map((b, k): ChoiceItem => ({
      tag: (b as Extract<Block, { type: 'tags' }>).tags[0],
      raw: (k ? b.lead : '') + b.raw,
    }))
    const end = flat[j].lead + flat[j].raw
    out.push({ type: 'choice', lead: flat[i].lead, raw: items.map((x) => x.raw).join('') + end, items, end })
    i = j
  }
  return out
}

/** 带竖线的标签（*id|标题）是一个场景，标题可以先空着；没有竖线的标签属于它前面的场景。 */
export function parseKs(text: string): KsDoc {
  const eol = text.includes('\r\n') ? '\r\n' : text.includes('\n') ? '\n' : '\r\n'
  const lines = splitLines(text)
  const chunks: { label: string | null; body: string }[] = [{ label: null, body: '' }]
  let inBlock: RegExp | null = null
  for (const raw of lines) {
    const body = bodyOf(raw)
    if (inBlock) {
      if (inBlock.test(raw)) inBlock = null
    } else {
      const open = /^(?:\[|@)\s*(iscript|macro)\b/.exec(body)
      if (open) {
        const close = new RegExp(`(?:\\[|^\\t*@)\\s*${BLOCK_TAGS[open[1]]}\\b`)
        if (!close.test(raw)) inBlock = close
      } else if (/^\*[^|]*\|/.test(body)) {
        chunks.push({ label: raw, body: '' })
        continue
      }
    }
    chunks.at(-1)!.body += raw
  }
  const scenes = chunks.slice(1).map((c): Scene => {
    const body = bodyOf(c.label!)
    const bar = body.indexOf('|')
    return { id: body.slice(0, bar).trim(), title: body.slice(bar + 1).trim() || '未命名', labelRaw: c.label!, ...parseBlocks(c.body) }
  })
  return { preamble: chunks[0].body, scenes, eol }
}

// ------------------------------------------------------------------ 输出

export const printBlocks = (blocks: Block[], tail: string, eol: string): string =>
  joinRaw([...blocks.map((b) => b.lead + b.raw), tail], eol)

/** 相接时补上缺失的换行（只有文件最后一行可以没有换行）。 */
function joinRaw(pieces: string[], eol: string): string {
  const real = pieces.filter((p) => p !== '')
  return real.map((p, i) => (i < real.length - 1 && !/[\r\n]$/.test(p) ? p + eol : p)).join('')
}

export const printKs = (doc: KsDoc): string =>
  joinRaw([doc.preamble, ...doc.scenes.flatMap((s) => [s.labelRaw, printBlocks(s.blocks, s.tail, doc.eol)])], doc.eol)

/** 文字写进源码：[ 要写成 [[；行首的 * ; @ 有特殊含义，换成全角；以【……】开头会被当成说话的人，换成〖……〗。 */
export function formatParts(parts: Part[], atLineStart: boolean): string {
  let s = parts.map((p) => ('text' in p ? p.text.replaceAll('[', '[[').replace(/[\r\n]+/g, ' ') : p.raw)).join('')
  return atLineStart ? notName(s.replace(/^\t+/, '').replace(/^[*;@]/, (c) => ({ '*': '＊', ';': '；', '@': '＠' })[c]!)) : s
}
const notName = (s: string) => s.replace(/^【([^】]*)】/, '〖$1〗')

export const partsText = (parts: Part[]): string => parts.map((p) => ('text' in p ? p.text : '')).join('')

export function makeLine(speaker: string | null, display: string | null, parts: Part[], eol: string, lead = ''): Block {
  const name = speaker === null ? '' : `【${speaker}${display ? `/${display}` : ''}】`
  const body = speaker === null ? formatParts(parts, true) : notName(formatParts(parts, false))
  return { type: 'line', lead, speaker, display, parts, raw: name + body + eol }
}

/** 内容没变就沿用原文，否则重新生成。 */
export function updateLine(old: Extract<Block, { type: 'line' }>, speaker: string | null, display: string | null, parts: Part[], eol: string): Block {
  const same =
    old.speaker === speaker &&
    (old.display || null) === (display || null) &&
    formatParts(old.parts, false) === formatParts(parts, false)
  if (same) return old
  const made = makeLine(speaker, display, parts, eol, old.lead)
  const indent = /^\t*/.exec(old.raw)![0]
  return { ...made, raw: indent + made.raw }
}

export const makeTags = (tags: Tag[], eol: string, lead = ''): Block => ({ type: 'tags', lead, tags, raw: tags.map(formatTag).join('') + eol })

export const makeNote = (text: string, eol: string, lead = ''): Block => ({
  type: 'note',
  lead,
  text,
  raw: text
    .split(/\r?\n/)
    .map((l) => `; ${l}${eol}`)
    .join(''),
})

export function makeChoice(items: ChoiceItem[], eol: string, lead = '', end = ''): Block {
  const done = items.map((x) => ({ tag: x.tag, raw: x.raw ?? formatTag(x.tag) + eol }))
  const tail = end || `[select]${eol}`
  return { type: 'choice', lead, items: done, end: tail, raw: done.map((x) => x.raw).join('') + tail }
}

export const makeCode = (source: string, eol: string, lead = ''): Block => {
  const raw = source.replace(/\r\n|\r|\n/g, eol).replace(/[\r\n]*$/, '') + eol
  return { type: 'code', lead, raw, reason: '脚本' }
}

export function makeScene(id: string, title: string, blocks: Block[], eol: string): Scene {
  return { id, title, labelRaw: `${id}|${cleanTitle(title)}${eol}`, blocks, tail: eol }
}

/** 同一个文件里编号重复的场景（多半是在源码里复制了一份），后面的换成新编号，不然改一场会连累另一场。taken：别处已经用掉的。 */
export function distinct(doc: KsDoc, taken: Iterable<string> = []): KsDoc {
  const used = new Set(taken)
  const all = new Set([...used, ...doc.scenes.map((s) => s.id)])
  if (doc.scenes.every((s) => !used.has(s.id) && used.add(s.id))) return doc
  used.clear()
  for (const t of taken) used.add(t)
  return {
    ...doc,
    scenes: doc.scenes.map((s) => {
      if (!used.has(s.id)) {
        used.add(s.id)
        return s
      }
      const id = newSceneId(all)
      all.add(id)
      used.add(id)
      return { ...s, id, labelRaw: s.labelRaw.replace(/^(\t*)\*[^|]*/, `$1${id}`) }
    }),
  }
}

export const cleanTitle = (t: string) => t.replace(/[\r\n|]+/g, ' ').trim() || '未命名'

export function renameScene(s: Scene, title: string, eol: string): Scene {
  const t = cleanTitle(title)
  return { ...s, title: t, labelRaw: `${s.id}|${t}${/[\r\n]+$/.exec(s.labelRaw)?.[0] ?? eol}` }
}

export const newSceneId = (taken: Iterable<string>): string => {
  const used = new Set(taken)
  for (;;) {
    const id = `*s_${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`
    if (!used.has(id)) return id
  }
}
