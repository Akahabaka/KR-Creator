// 从剧本推算节点图：场景之间的跳转和选项。
import { attr, type Block, type KsDoc, type Tag } from './ks.ts'

export interface SceneRef {
  file: string
  scene: string
}
export type EdgeKind = 'next' | 'jump' | 'choice'
export interface Edge {
  from: SceneRef
  /** null 表示目标不存在。 */
  to: SceneRef | null
  kind: EdgeKind
  /** 选项文字，或跳转条件。 */
  label: string
  /** 写在源码里的目标，用于提示。 */
  target: string
  /** 写在哪一段；选项还有是第几个。 */
  block: number
  item: number
}

const RETURN_TO_TITLE = 'title.ks'

/** 一段里按顺序出现的全部标签。 */
export function tagsIn(b: Block): Tag[] {
  if (b.type === 'tags') return b.tags
  if (b.type === 'line') return b.parts.flatMap((p) => ('tag' in p ? [p.tag] : []))
  return b.type === 'choice' ? b.items.map((i) => i.tag) : []
}
export const tagsOf = (blocks: Block[]): Tag[] => blocks.flatMap(tagsIn)

/** 场景中间的位置标记（没有标题的 *名字）；不是就返回空。别处可以直接跳到这里。 */
export const markOf = (b: Block): string => (b.type === 'code' && b.reason === '位置标记' ? b.raw.trim().split('|')[0] : '')

/** 场景结尾会不会继续往下走到文件里的下一个场景。 */
export function fallsThrough(blocks: Block[]): boolean {
  // 每层“如果”记下：进来之前走没走、有没有“否则”、到现在是不是每一支都走了
  const open: { before: boolean; other: boolean; all: boolean }[] = []
  let left = false
  /** 已经离开这一场，后面的演不到；遇到位置标记又从那里演起。 */
  let gone = false
  for (const b of blocks) {
    if (markOf(b)) {
      gone = left = false
      open.length = 0
    }
    if (gone) continue
    // 引擎规定选项之后的内容走不到：每个选项都必须指明去处
    if (b.type === 'choice') gone = true
    if (b.type !== 'tags') continue
    for (const t of b.tags) {
      const top = open.at(-1)
      if (t.name === 'if' || t.name === 'ignore') {
        open.push({ before: left, other: false, all: true })
        left = false
      } else if ((t.name === 'elsif' || t.name === 'else') && top) {
        top.all &&= left
        top.other ||= t.name === 'else'
        left = false
      } else if ((t.name === 'endif' || t.name === 'endignore') && top) {
        open.pop()
        left = top.before || (top.other && top.all && left)
      } else if (t.name === 's' || (['jump', '结束作品'].includes(t.name) && !attr(t, 'cond'))) left = true
      if (left && !open.length) {
        gone = true
        break
      }
    }
  }
  return !gone
}

export function buildEdges(files: Map<string, KsDoc>): Edge[] {
  const edges: Edge[] = []
  /** 文件里的编号和位置标记各属于哪一场。 */
  const places = new Map([...files].map(([f, d]) => [f, new Map(d.scenes.flatMap((s) => s.blocks.flatMap((b) => markOf(b) || []).map((m) => [m, s] as const)).concat(d.scenes.map((s) => [s.id, s] as const)))]))
  for (const [file, doc] of files) {
    doc.scenes.forEach((scene, index) => {
      const from = { file, scene: scene.id }
      const resolve = (t: Tag): { to: SceneRef | null; target: string } | null => {
        const storage = attr(t, 'storage') || file
        const target = attr(t, 'target') || ''
        if (!attr(t, 'storage') && !target) return null
        if (storage === RETURN_TO_TITLE) return null
        const hit = target ? places.get(storage)?.get(target) : files.get(storage)?.scenes[0]
        return { to: hit ? { file: storage, scene: hit.id } : null, target: storage === file ? target : `${storage}${target}` }
      }
      let cond = ''
      for (const [block, item, t] of scene.blocks.flatMap((b, i) => tagsIn(b).map((x, k) => [i, k, x] as const))) {
        if (t.name === 'if' || t.name === 'elsif') cond = attr(t, 'exp') ?? ''
        else if (t.name === 'else') cond = '否则'
        else if (t.name === 'endif') cond = ''
        if (t.name !== 'jump' && t.name !== 'seladd') continue
        const r = resolve(t)
        // 跳到自己这一场里的位置标记不算连线
        if (!r || (r.to?.scene === scene.id && r.to.file === file && r.target !== scene.id)) continue
        edges.push({
          from,
          ...r,
          block,
          item,
          kind: t.name === 'jump' ? 'jump' : 'choice',
          label: t.name === 'jump' ? (attr(t, 'cond') ?? cond) : (attr(t, 'text') ?? ''),
        })
      }
      const next = doc.scenes[index + 1]
      if (next && fallsThrough(scene.blocks)) edges.push({ from, to: { file, scene: next.id }, kind: 'next', label: '', target: next.id, block: scene.blocks.length, item: 0 })
    })
  }
  return edges
}

/** 从开头走不到的场景。 */
export function unreachable(files: Map<string, KsDoc>, start: SceneRef, edges = buildEdges(files)): SceneRef[] {
  const key = (r: SceneRef) => r.file + r.scene
  const seen = new Set([key(start)])
  const queue = [start]
  while (queue.length) {
    const cur = key(queue.shift()!)
    for (const e of edges)
      if (e.to && key(e.from) === cur && !seen.has(key(e.to))) {
        seen.add(key(e.to))
        queue.push(e.to)
      }
  }
  return [...files].flatMap(([file, d]) => d.scenes.map((s) => ({ file, scene: s.id }))).filter((r) => !seen.has(key(r)))
}
