// 一场戏的头尾，和“演到某一句时玩家看到什么”。
//
// 每章开头的“清空画面”和每场结尾的去处由软件打理：稿纸上不当卡片露出来，全选删除也碰不到它们。
import { endLine, getScene, sceneEnd, type Docs } from './edit.ts'
import { buildEdges, fallsThrough, type SceneRef } from './graph.ts'
import { attr, makeTags, type Block, type KsDoc, type Scene, type Tag } from './ks.ts'
import { DISTANCES, LEAVE, POSITIONS, TIMES } from './names.ts'
import type { Project } from './project.ts'

export interface Frame {
  head: Block[]
  body: Block[]
  tail: Block[]
}
const clears = (b: Block | undefined) => b?.type === 'tags' && b.tags.some((t) => t.name === 'initscene')
const ending = (eol: string) => makeTags([{ name: '结束作品', attrs: [] }], eol)

/** 把一场分成头、作者写的、尾。first：是不是这一章的第一场。 */
export function frameOf(scene: Scene, first: boolean): Frame {
  const top = scene.blocks[0]
  const n = first && clears(top) && top.type === 'tags' && top.tags.length === 1 ? 1 : 0
  const rest = scene.blocks.slice(n)
  const end = sceneEnd({ ...scene, blocks: rest })
  const last = rest.at(-1)
  const cut = (end.kind === 'jump' || end.kind === 'ending') && end.block === rest.length - 1 && last?.type === 'tags' && last.tags.length === 1 ? 1 : 0
  return { head: scene.blocks.slice(0, n), body: rest.slice(0, rest.length - cut), tail: rest.slice(rest.length - cut) }
}

/**
 * 换掉作者写的部分，头尾照旧。正文新写了去处（比如以选项收尾）就先不要尾巴；去处被删掉了就补上“结束作品”。
 * was：稿纸上一次载入时的分法。稿纸上看不见的头尾只有它记得，每次都从它取，正文怎么改也不会弄丢作者选过的去处。
 */
export function setBody(docs: Docs, r: SceneRef, body: Block[], was?: Frame): Docs {
  const doc = docs.get(r.file)!
  const at = doc.scenes.findIndex((s) => s.id === r.scene)
  const old = doc.scenes[at]
  const before = was ?? frameOf(old, at === 0)
  const { head, tail } = before
  let blocks = [...head, ...body]
  // 正文本来就像是走不到尾巴（中间有跳转和位置标记），尾巴却写着：照原样留着
  if (fallsThrough(body) || (tail.length && !fallsThrough(before.body))) {
    // 文件里本来就接着往下一场走的，照旧
    const keep = tail.length ? tail : fallsThrough([...head, ...before.body]) && at < doc.scenes.length - 1 ? [] : [ending(doc.eol)]
    if (keep.length) blocks = [...endLine(blocks, doc.eol), ...keep]
  }
  return new Map([...docs].map(([f, d]) => [f, f === r.file ? { ...doc, scenes: doc.scenes.with(at, { ...old, blocks }) } : d]))
}

/** 给引擎的剧本：init 为真时开头一定先清空画面，不然标题画面会留在底下；最后一场没写去处就在那里结束，不会停在原地。 */
export function runnable(doc: KsDoc, init: boolean): KsDoc {
  if (!doc.scenes.length) return doc
  let scenes = doc.scenes
  const first = scenes[0].blocks
  const at = first.findIndex(clears)
  // 清空之前已经演了东西，等于开头没清
  if (init && (at < 0 || first.slice(0, at).some((b) => ['line', 'tags', 'choice'].includes(b.type)))) scenes = scenes.with(0, { ...scenes[0], blocks: [makeTags([{ name: 'initscene', attrs: [] }], doc.eol), ...scenes[0].blocks] })
  // 只有名字没有话的台词，引擎会把下一句旁白算到这个人头上
  const mute = (b: Block) => b.type === 'line' && b.speaker !== null && !b.parts.length
  if (scenes.some((s) => s.blocks.some(mute))) scenes = scenes.map((s) => ({ ...s, blocks: s.blocks.filter((b) => !mute(b)) }))
  const last = scenes.at(-1)!
  if (fallsThrough(last.blocks)) scenes = scenes.with(-1, { ...last, blocks: [...endLine(last.blocks, doc.eol), ending(doc.eol)] })
  return scenes === doc.scenes ? doc : { ...doc, scenes }
}

// ------------------------------------------------------------------ 演到某一句时的画面

export interface Actor {
  /** 角色编号。 */
  id: string
  name: string
  face: string
  position: string
  distance: string
}
export interface Stage {
  background: { id: string; name: string; time: string } | null
  picture: string | null
  actors: Actor[]
  /** 对话框铺满全屏。 */
  full: boolean
}
export const EMPTY: Stage = { background: null, picture: null, actors: [], full: false }

const bare = (t: Tag, names: { name: string }[]) => t.attrs.find((a) => a.value === null && names.some((n) => n.name === a.name))?.name

/** 一条指令之后的画面。 */
export function applyTag(s: Stage, t: Tag, p: Project): Stage {
  if (t.name === 'initscene') return EMPTY
  if (t.name === '对话框铺满' || t.name === '对话框下方') return { ...s, full: t.name === '对话框铺满' }
  if (t.name === 'ev') return { ...s, picture: attr(t, 'hide') === undefined ? (attr(t, 'file') ?? null) : null }
  const bg = p.backgrounds.find((b) => b.name === t.name)
  if (bg) return { ...s, background: { id: bg.id, name: bg.name, time: bare(t, TIMES) ?? s.background?.time ?? TIMES[0].name } }
  const c = p.characters.find((x) => x.name === t.name)
  if (!c) return s
  const old = s.actors.find((a) => a.id === c.id)
  if (t.attrs.some((a) => a.name === LEAVE)) return old ? { ...s, actors: s.actors.filter((a) => a !== old) } : s
  const now: Actor = {
    id: c.id,
    name: c.name,
    face: bare(t, c.faces) ?? old?.face ?? c.defaultFace,
    position: bare(t, POSITIONS) ?? old?.position ?? POSITIONS[0].name,
    distance: bare(t, DISTANCES) ?? old?.distance ?? '平常距离',
  }
  return { ...s, actors: old ? s.actors.map((a) => (a === old ? now : a)) : [...s.actors, now] }
}

/** 连线只跟剧本有关，剧本没变就不重算：光标每动一下都要用。 */
const known = new WeakMap<Docs, ReturnType<typeof buildEdges>>()
const edgesOf = (docs: Docs) => {
  if (!known.has(docs)) known.set(docs, buildEdges(docs))
  return known.get(docs)!
}

/** 演到第 block 段时的画面；这一段是指令的话，算上它。从别的场接过来时，先看那一场结束时留下了什么。 */
export const stageAt = (p: Project, docs: Docs, r: SceneRef, block: number): Stage => stageBefore(p, docs, r, getScene(docs, r)?.blocks[block]?.type === 'tags' ? block + 1 : block)
/** 第 block 段还没演时的画面。 */
export function stageBefore(p: Project, docs: Docs, r: SceneRef, block: number, seen: string[] = []): Stage {
  const scene = docs.get(r.file)?.scenes.find((s) => s.id === r.scene)
  if (!scene) return EMPTY
  const key = r.file + r.scene
  const from = seen.includes(key) ? undefined : edgesOf(docs).find((e) => e.to?.file === r.file && e.to.scene === r.scene && !(e.from.file === r.file && e.from.scene === r.scene))
  let now = from && !clears(scene.blocks[0]) ? stageBefore(p, docs, from.from, from.block, [...seen, key]) : EMPTY
  // “如果”的几支各从同一个画面开始；出来以后按第一支算
  const open: { start: Stage; first: Stage | null }[] = []
  for (const b of scene.blocks.slice(0, block)) {
    if (b.type !== 'tags') continue
    for (const t of b.tags) {
      const top = open.at(-1)
      if (t.name === 'if') open.push({ start: now, first: null })
      else if ((t.name === 'else' || t.name === 'elsif') && top) {
        top.first ??= now
        now = top.start
      } else if (t.name === 'endif' && top) {
        now = top.first ?? now
        open.pop()
      } else now = applyTag(now, t, p)
    }
  }
  return now
}

// ------------------------------------------------------------------ 画面指令该排在哪

/** 要在一句话说出来之前布置好的指令：0 背景和 CG，1 人物，2 其他。返回 -1 的（退场、等待、收尾类）留在这句话后面。 */
export function stagingRank(t: Tag, p: Project): number {
  if (t.name === 'ev') return attr(t, 'hide') === undefined ? 0 : -1
  if (p.backgrounds.some((b) => b.name === t.name)) return 0
  if (p.characters.some((c) => c.name === t.name)) return t.attrs.some((a) => a.name === LEAVE) ? -1 : 1
  if (t.name === 'bgm' || t.name === 'se') return attr(t, 'play') !== undefined ? 2 : -1
  return ['画面震动', '重重一震', '持续晃动', '镜头推近', '镜头平移', '画面变暗', '画面变白', '闪白', '闪红', '回忆开始', '宽银幕开始', '画面故障'].includes(t.name) ? 2 : -1
}
/** 整张卡片的次序：有一条该留在后面，整张都留在后面。 */
export const blockRank = (b: Block | null | undefined, p: Project): number => {
  if (b?.type !== 'tags') return -1
  const all = b.tags.map((t) => stagingRank(t, p))
  return all.includes(-1) ? -1 : Math.min(...all)
}

/** 稿纸上的一行。opens：是“如果”。 */
export interface PaperRow {
  line: boolean
  blank: boolean
  speaker: string | null
  opens: boolean
}
/**
 * 先写了台词、回头才加背景和人物时，该放到哪一行前面。row 是照光标本来要放的行，now 是那里的画面。
 * 第一张背景放到第一句前面；还没上场就说过话的人，放到这个人开口之前。
 */
export function earlier(rows: PaperRow[], row: number, t: Tag, now: Stage, p: Project): number {
  if (p.backgrounds.some((b) => b.name === t.name)) {
    if (now.background || now.picture !== null) return row
    const k = rows.findIndex((r) => r.opens || (r.line && !r.blank))
    return k >= 0 && k < row ? k : row
  }
  if (!p.characters.some((c) => c.name === t.name) || stagingRank(t, p) !== 1 || now.actors.some((a) => a.name === t.name)) return row
  let out = row
  for (let k = row - 1; k >= 0 && rows[k].line; k--) if (rows[k].speaker === t.name) out = k
  return out
}

const X = Object.fromEntries(POSITIONS.map((x) => [x.name, Number(/int (-?\d+)/.exec(x.tjs)![1])]))
/** 给要上场的人找个不挡着别人的位置。 */
export function freeSpot(now: Stage, id: string): string {
  const taken = now.actors.filter((a) => a.id !== id).map((a) => X[a.position] ?? 0)
  const room = (n: string) => Math.min(Infinity, ...taken.map((x) => Math.abs(X[n] - x)))
  const order = taken.length ? ['靠右', '靠左', '居中', '最右', '最左', '中右', '中左'] : ['居中']
  return order.find((n) => room(n) >= 480) ?? order.toSorted((a, b) => room(b) - room(a))[0]
}
/** 让一个人上场的写法。只有一个人站在正中时，请那个人往左让一让。已经在场就只写表情。 */
export function entrance(now: Stage, c: { id: string; name: string; defaultFace: string }): string {
  const here = now.actors.find((a) => a.id === c.id)
  if (here) return `[${c.name} ${here.face}]`
  const aside = now.actors.length === 1 && now.actors[0].position === '居中' ? `[${now.actors[0].name} 靠左]` : ''
  return `[${c.name} ${c.defaultFace} ${freeSpot(now, c.id)}]${aside}`
}

/** 紧跟在第 block 段后面的背景和人物：玩家看完那句才会出现。 */
export function lateStaging(blocks: Block[], block: number, p: Project): Block[] {
  const out: Block[] = []
  for (let i = block + 1; i < blocks.length && [0, 1].includes(blockRank(blocks[i], p)); i++) out.push(blocks[i])
  return out
}
/** 把它们提到那句前面，背景在前、人物在后。 */
export function liftStaging(docs: Docs, r: SceneRef, block: number, p: Project): Docs {
  const doc = docs.get(r.file)!
  return new Map([...docs].map(([f, d]) => [f, f !== r.file ? d : { ...doc, scenes: doc.scenes.map((s) => {
    const late = lateStaging(s.blocks, block, p)
    if (s.id !== r.scene || !late.length) return s
    const line = s.blocks[block]
    const moved = endLine(late, doc.eol).toSorted((a, b) => blockRank(a, p) - blockRank(b, p)).map((b, i) => ({ ...b, lead: i ? '' : line.lead }))
    // 这句前面已经有人物时，背景排到人物前面去
    let at = block
    while (at > 0 && blockRank(s.blocks[at - 1], p) === 1) at--
    const back = moved.filter((b) => blockRank(b, p) === 0)
    const rest = moved.filter((b) => blockRank(b, p) !== 0)
    return { ...s, blocks: [...s.blocks.slice(0, at), ...back, ...s.blocks.slice(at, block), ...rest, ...endLine([{ ...line, lead: '' }], doc.eol), ...s.blocks.slice(block + 1 + late.length)] }
  }) }]))
}
