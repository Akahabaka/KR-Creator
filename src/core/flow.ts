// 预览用：算出一句台词在引擎里的编号，并把沿途的条件改成走得到那一句。
import { buildEdges, type Edge } from './graph.ts'
import { attr, formatTag, makeTags, printKs, withAttr, type Block, type KsDoc, type Part, type Scene, type Tag } from './ks.ts'
import { runnable } from './stage.ts'

/** 不会把一句话拆开的行内标签；其他标签会让引擎把前后算成两段文字。 */
const JOINING = new Set(['r', 'l', 'ruby', 'hch', 'graph'])

/** 一句台词在引擎里算几段文字。 */
export function segments(parts: Part[]): number {
  let n = 0
  let open = false
  for (const p of parts) {
    if ('text' in p) {
      if (!open && p.text !== '') n++
      if (p.text !== '') open = true
    } else if (!JOINING.has(p.tag.name)) open = false
  }
  return n
}

/** 从某段开始播放时应跳到的文字编号（从 1 起）；后面没有台词时返回最后一段。 */
export function textIndex(scene: Scene, block: number): number {
  let n = 0
  let total = 0
  scene.blocks.forEach((b, i) => {
    const s = b.type === 'line' ? segments(b.parts) : 0
    if (i < block) n += s
    total += s
  })
  return Math.max(1, Math.min(n + 1, total))
}

/** 引擎报告的文字编号对应哪一段。 */
export function blockAt(scene: Scene, index: number): number {
  let n = 0
  for (let i = 0; i < scene.blocks.length; i++) {
    const b = scene.blocks[i]
    if (b.type !== 'line') continue
    n += segments(b.parts)
    if (n >= index) return i
  }
  return -1
}

/** 某段是不是夹在“如果”和“结束如果”中间。 */
export function insideIf(blocks: Block[], block: number): boolean {
  let depth = 0
  for (const b of blocks.slice(0, block)) if (b.type === 'tags') for (const t of b.tags) depth = Math.max(0, depth + (t.name === 'if' ? 1 : t.name === 'endif' ? -1 : 0))
  return depth > 0
}

const leaves = (t: Tag) => ['jump', '结束作品', 's'].includes(t.name)
const falsy = (t: Tag, key: string) => withAttr(t, key, 'false')
const truthy = (t: Tag, key: string) => withAttr(t, key, 'true')

/** 改写条件，使场景从头播放时一定能走到 target 段（target 为段数时表示走到场景末尾）。 */
export function forceReach(blocks: Block[], target: number, eol: string): Block[] {
  type Spot = { b: number; t: number; tag: Tag }
  type Chain = { heads: Spot[]; leaving: Set<number> }
  const edits = new Map<string, Tag>()
  const set = (s: Spot, tag: Tag) => edits.set(`${s.b}:${s.t}`, tag)
  const stack: Chain[] = []
  const isCond = (s: Spot) => s.tag.name !== 'else'
  for (let b = 0; b < Math.min(target, blocks.length); b++) {
    const block = blocks[b]
    if (block.type !== 'tags') continue
    block.tags.forEach((tag, t) => {
      const spot = { b, t, tag }
      const top = stack.at(-1)
      if (tag.name === 'if') stack.push({ heads: [spot], leaving: new Set() })
      else if ((tag.name === 'elsif' || tag.name === 'else') && top) top.heads.push(spot)
      else if (tag.name === 'endif' && top) {
        stack.pop()
        if (!top.leaving.size) return
        // 让会离开场景的分支都不成立；若离开的是“否则”，就选第一个不离开的分支
        const stay = top.heads.findIndex((_, i) => !top.leaving.has(i))
        top.heads.forEach((h, i) => {
          if (!isCond(h)) return
          if (top.leaving.has(i)) set(h, falsy(h.tag, 'exp'))
          else if (i === stay && top.heads.some((x, k) => !isCond(x) && top.leaving.has(k))) set(h, truthy(h.tag, 'exp'))
        })
      } else if (leaves(tag)) {
        if (attr(tag, 'cond') !== undefined) set(spot, falsy(tag, 'cond'))
        else if (top) top.leaving.add(top.heads.length - 1)
      }
    })
  }
  for (const c of stack)
    c.heads.forEach((h, i) => {
      if (isCond(h)) set(h, i === c.heads.length - 1 ? truthy(h.tag, 'exp') : falsy(h.tag, 'exp'))
    })
  if (!edits.size) return blocks
  return blocks.map((block, b) =>
    block.type === 'tags' && block.tags.some((_, t) => edits.has(`${b}:${t}`)) ? makeTags(block.tags.map((x, t) => edits.get(`${b}:${t}`) ?? x), eol, block.lead) : block,
  )
}

/** 场景里通向 to 的那个跳转所在的段落，-1 表示顺着往下走。 */
function exitBlock(scene: Scene, edge: Edge): number {
  return edge.kind === 'next' ? scene.blocks.length : edge.block
}

/** 供预览的剧本：保证从文件开头能走到指定场景的指定段。 */
export function previewText(file: string, doc: KsDoc, sceneId: string, block: number): string {
  const edges = buildEdges(new Map([[file, doc]])).filter((e) => e.to)
  const start = doc.scenes[0]?.id
  const via = new Map<string, Edge>()
  const queue = [start]
  const seen = new Set(queue)
  while (queue.length && !seen.has(sceneId)) {
    const cur = queue.shift()!
    for (const e of edges)
      if (e.from.scene === cur && !seen.has(e.to!.scene)) {
        seen.add(e.to!.scene)
        via.set(e.to!.scene, e)
        queue.push(e.to!.scene)
      }
  }
  const change = new Map<string, Scene>()
  const target = doc.scenes.find((s) => s.id === sceneId)
  if (!target) return printKs(runnable(doc, true))
  change.set(sceneId, { ...target, blocks: forceReach(target.blocks, block, doc.eol) })
  if (seen.has(sceneId)) {
    for (let id = sceneId; via.has(id); ) {
      const e = via.get(id)!
      const from = doc.scenes.find((s) => s.id === e.from.scene)!
      const at = exitBlock(from, e)
      let blocks = forceReach(from.blocks, at, doc.eol)
      const b = blocks[at]
      if (b?.type === 'tags') {
        const open = (t: Tag, i: number) => (i === e.item && attr(t, 'cond') !== undefined ? truthy(t, 'cond') : t)
        blocks = blocks.with(at, makeTags(b.tags.map(open), doc.eol, b.lead))
      }
      change.set(from.id, { ...from, blocks })
      id = from.id
    }
  } else {
    // 只能从别的章节进来的场景：从文件开头直接跳过去
    const first = change.get(start) ?? doc.scenes[0]
    const init = first.blocks.findIndex((b) => b.type === 'tags' && b.tags.some((t) => t.name === 'initscene'))
    const raw = formatTag({ name: 'jump', attrs: [{ name: 'target', value: sceneId }] }) + doc.eol
    const jump: Block = { type: 'code', lead: '', raw, reason: '预览' }
    const prep = target.blocks.some((b) => b.type === 'tags' && b.tags.some((t) => t.name === 'initscene')) || init < 0 ? [jump] : [...first.blocks.slice(0, init + 1).filter((b) => b.type !== 'line' && b.type !== 'choice'), jump]
    change.set(start, { ...first, blocks: [...prep, ...first.blocks.slice(init + 1)] })
  }
  return printKs(runnable({ ...doc, scenes: doc.scenes.map((s) => change.get(s.id) ?? s) }, true))
}
