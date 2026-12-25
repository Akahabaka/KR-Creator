// 在整部作品的台词和选项文字里查找、替换。
import { mapScene, type Docs } from './edit.ts'
import { attr, makeChoice, parseBlocks, partsText, plainText, printBlocks, updateLine, withAttr, type Block, type Part } from './ks.ts'
import type { Project } from './project.ts'

export interface Hit {
  file: string
  scene: string
  block: number
  /** 选项里的第几条；-1 表示这是一句台词。 */
  item: number
  /** 在这句话的文字里从哪到哪，不算夹在中间的效果。 */
  from: number
  to: number
}

/** 不分大小写，前后不重叠。 */
export function matchesIn(text: string, q: string): [number, number][] {
  if (!q) return []
  const [hay, needle] = [text.toLowerCase(), q.toLowerCase()]
  // 个别字母变成小写后长度会变，那样位置就对不上了，改为分大小写
  const [a, b] = hay.length === text.length && needle.length === q.length ? [hay, needle] : [text, q]
  const out: [number, number][] = []
  for (let i = a.indexOf(b); i >= 0; i = a.indexOf(b, i + b.length)) out.push([i, i + b.length])
  return out
}

/** 按故事里的先后排好的全部结果。 */
export function findAll(docs: Docs, p: Project, q: string): Hit[] {
  if (!q) return []
  return p.chapters.flatMap(({ file }) =>
    (docs.get(file)?.scenes ?? []).flatMap((s) =>
      s.blocks.flatMap((b, block): Hit[] => {
        const hits = (text: string, item: number) => matchesIn(text, q).map(([from, to]) => ({ file, scene: s.id, block, item, from, to }))
        if (b.type === 'line') return hits(partsText(b.parts), -1)
        if (b.type === 'choice') return b.items.flatMap((x, i) => hits(attr(x.tag, 'text') ?? '', i))
        return []
      }),
    ),
  )
}

export const sameHit = (a: Hit | null, b: Hit | null) => !!a && !!b && a.file === b.file && a.scene === b.scene && a.block === b.block && a.item === b.item && a.from === b.from

/** 从某处往后数的第一个结果，到底了就回到开头；wrap 为 false 时到底就算没有了。 */
export function hitAfter(docs: Docs, p: Project, hits: Hit[], at: { file: string; scene: string; block: number; item?: number; from?: number }, wrap = true): Hit | null {
  const place = (h: { file: string; scene: string }) => [p.chapters.findIndex((c) => c.file === h.file), docs.get(h.file)?.scenes.findIndex((s) => s.id === h.scene) ?? -1]
  const start = [...place(at), at.block, at.item ?? -1, at.from ?? 0]
  const later = (h: Hit) => {
    const spot = [...place(h), h.block, h.item, h.from]
    const i = spot.findIndex((n, k) => n !== start[k])
    return i < 0 || spot[i] > start[i]
  }
  return hits.find(later) ?? (wrap ? hits[0] : null) ?? null
}

/** 换掉一句话里的几处文字。夹在中间的效果标签留在原处。 */
function swap(parts: Part[], spots: [number, number][], to: string): Part[] {
  const out: Part[] = []
  let at = 0
  for (const p of parts) {
    if (!('text' in p)) {
      out.push(p)
      continue
    }
    const end = at + p.text.length
    let text = ''
    let done = at
    for (const [a, b] of spots) {
      if (b <= at || a >= end) continue
      text += p.text.slice(done - at, Math.max(a, at) - at)
      // 跨过效果标签的一处，新的字放在它开头的那一段
      if (a >= at) text += to
      done = Math.min(b, end)
    }
    text += p.text.slice(done - at)
    if (text) out.push({ text })
    at = end
  }
  return out
}

/** hits 里的每一处都换成 to。 */
export function replaceHits(docs: Docs, hits: Hit[], to: string): Docs {
  let out = docs
  const scenes = new Map(hits.map((h) => [`${h.file} ${h.scene}`, h]))
  for (const { file, scene } of scenes.values()) {
    const mine = hits.filter((h) => h.file === file && h.scene === scene)
    out = mapScene(out, { file, scene }, (s, eol) => {
      let emptied = false
      const blocks = s.blocks.map((b, i): Block => {
        const here = mine.filter((h) => h.block === i)
        if (!here.length) return b
        const spots = (item: number) => here.filter((h) => h.item === item).map((h): [number, number] => [h.from, h.to])
        if (b.type === 'line') {
          const parts = swap(b.parts, spots(-1), to)
          if (b.speaker === null && !parts.length) emptied = true
          return updateLine(b, b.speaker, b.display, parts, /[\r\n]+$/.exec(b.raw)?.[0] ?? '')
        }
        if (b.type !== 'choice') return b
        const items = b.items.map((x, k) => {
          const at = spots(k)
          return at.length ? { tag: withAttr(x.tag, 'text', plainText(partsText(swap([{ text: attr(x.tag, 'text') ?? '' }], at, to)))), raw: null } : x
        })
        return makeChoice(items, eol, b.lead, b.end)
      })
      // 整句旁白都删空了就只剩一个空行，空行不算一段
      return emptied ? { ...s, ...parseBlocks(printBlocks(blocks, s.tail, eol)) } : { ...s, blocks }
    })
  }
  return out
}
