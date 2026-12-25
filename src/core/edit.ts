// 对整个剧本的改动：都返回新的数据，不改原来的。没有动到的段落保留原文。
import { buildEdges, fallsThrough, markOf, unreachable, type SceneRef } from './graph.ts'
import {
  attr, distinct, formatTag, makeChoice, makeLine, makeScene, makeTags, newSceneId, parseKs, printBlocks, printKs, renameScene, withAttr,
  type Attr, type Block, type ChoiceItem, type KsDoc, type Part, type Scene, type Tag,
} from './ks.ts'
import { speakerIn } from './import-text.ts'
import type { Project } from './project.ts'
import { withTarget, type SceneInfo } from './tags.ts'

export type Docs = Map<string, KsDoc>

export const sceneInfos = (docs: Docs, p: Project): SceneInfo[] =>
  p.chapters.flatMap((c) => (docs.get(c.file)?.scenes ?? []).map((s, i) => ({ file: c.file, id: s.id, title: s.title, chapter: c.title, first: i === 0 })))

export const getScene = (docs: Docs, r: SceneRef): Scene | undefined => docs.get(r.file)?.scenes.find((s) => s.id === r.scene)

export function setDoc(docs: Docs, file: string, doc: KsDoc): Docs {
  return new Map([...docs].map(([f, d]) => [f, f === file ? doc : d]))
}
export function mapScene(docs: Docs, r: SceneRef, fn: (s: Scene, eol: string) => Scene): Docs {
  const doc = docs.get(r.file)
  if (!doc) return docs
  return setDoc(docs, r.file, { ...doc, scenes: doc.scenes.map((s) => (s.id === r.scene ? fn(s, doc.eol) : s)) })
}
export const setBlocks = (docs: Docs, r: SceneRef, blocks: Block[]): Docs => mapScene(docs, r, (s) => ({ ...s, blocks }))

export const sceneSource = (s: Scene, eol: string) => s.labelRaw + printBlocks(s.blocks, s.tail, eol)

/** 一场的源码是不是以“*编号|标题”开头。开头这一行没写完整时先别收，不然整场会并进前一场。 */
export const startsWithLabel = (source: string) => {
  const d = parseKs(source)
  return d.scenes.length > 0 && !d.preamble.trim()
}
/** 用改过的源码替换一个场景。源码里可能多出或少掉场景标签，所以整份重新解析。 */
export function setSceneSource(docs: Docs, r: SceneRef, source: string): Docs {
  const doc = docs.get(r.file)!
  const eol = doc.eol
  const at = doc.scenes.findIndex((s) => s.id === r.scene)
  const text = printKs(distinct(parseKs(source.replace(/\r\n|\r|\n/g, eol)), doc.scenes.filter((_, i) => i !== at).map((s) => s.id)))
  const print = (d: KsDoc) => printKs(d)
  const before = print({ ...doc, scenes: doc.scenes.slice(0, at) })
  const after = print({ preamble: '', scenes: doc.scenes.slice(at + 1), eol })
  const end = (s: string) => (s && !/[\r\n]$/.test(s) ? s + eol : s)
  return setDoc(docs, r.file, { ...parseKs(end(before) + (after ? end(text) : text) + after), eol })
}
export const setFileSource = (docs: Docs, file: string, source: string): Docs => {
  const eol = docs.get(file)!.eol
  return setDoc(docs, file, { ...distinct(parseKs(source.replace(/\r\n|\r|\n/g, eol))), eol })
}

// ------------------------------------------------------------------ 场景怎么结束

export type SceneEnd =
  | { kind: 'choice'; block: number }
  | { kind: 'jump'; block: number; tag: Tag }
  | { kind: 'ending'; block: number; tag: Tag }
  /** 在 [s] 停住，或“如果”的每一支都有去处。 */
  | { kind: 'stop' }
  /** 没写去处，会接着播放文件里的下一场；没有下一场就是作品到此结束。 */
  | { kind: 'fall' }

export function sceneEnd(s: Scene): SceneEnd {
  if (fallsThrough(s.blocks)) return { kind: 'fall' }
  let depth = 0
  let end: SceneEnd = { kind: 'stop' }
  // 中间有位置标记的，看最后一个标记之后
  const from = s.blocks.findLastIndex((b) => markOf(b)) + 1
  // 玩家选完就离开这一场，选项后面写什么都演不到
  const choice = s.blocks.findIndex((b, i) => i >= from && b.type === 'choice')
  if (choice >= 0) return { kind: 'choice', block: choice }
  s.blocks.forEach((b, block) => {
    if (block < from || b.type !== 'tags') return
    for (const tag of b.tags) {
      if (tag.name === 'if' || tag.name === 'ignore') depth++
      else if (tag.name === 'endif' || tag.name === 'endignore') depth = Math.max(0, depth - 1)
      // “如果”里面的去处不是整场的去处
      else if (!depth && ['jump', '结束作品'].includes(tag.name) && attr(tag, 'cond') === undefined) end = { kind: tag.name === 'jump' ? 'jump' : 'ending', block, tag }
    }
  })
  return end
}

/** 改场景结尾的去处。null 表示作品在这里结束。结尾是选项时不变。 */
export function setNext(docs: Docs, r: SceneRef, to: { file: string; id: string } | null): Docs {
  return mapScene(docs, r, (s, eol) => {
    const end = sceneEnd(s)
    if (end.kind === 'choice' || end.kind === 'stop') return s
    const next = to ? withTarget({ name: 'jump', attrs: [] }, to, r.file) : { name: '结束作品', attrs: [] }
    if (end.kind === 'jump' || end.kind === 'ending') {
      const b = s.blocks[end.block]
      if (b.type !== 'tags') return s
      const made = end.kind === 'jump' && to ? withTarget(end.tag, to, r.file) : next
      return { ...s, blocks: s.blocks.with(end.block, makeTags(b.tags.map((t) => (t === end.tag ? made : t)), eol, b.lead)) }
    }
    return { ...s, blocks: [...endLine(s.blocks, eol), makeTags([next], eol)] }
  })
}
/** 在后面接东西之前，保证最后一段有换行。 */
export const endLine = (blocks: Block[], eol: string): Block[] => {
  const last = blocks.at(-1)
  return last && !/[\r\n]$/.test(last.raw) ? blocks.with(-1, { ...last, raw: last.raw + eol }) : blocks
}

// ------------------------------------------------------------------ 把新场景接进故事

const same = (a: SceneRef, b: SceneRef) => a.file === b.file && a.scene === b.scene

/** 按章节顺序排在前面的那一场，如果它还是自带的收尾（没起结局名），就能改成接到 r。 */
export function joinPoint(p: Project, docs: Docs, r: SceneRef): SceneRef | null {
  const order = sceneInfos(docs, p).map((s): SceneRef => ({ file: s.file, scene: s.id }))
  const prev = order[order.findIndex((x) => same(x, r)) - 1]
  const end = prev && sceneEnd(getScene(docs, prev)!)
  // 章节的最后一场没写去处，也等于在那里结束
  const open = end?.kind === 'fall' && docs.get(prev.file)!.scenes.at(-1)!.id === prev.scene
  return open || (end?.kind === 'ending' && !attr(end.tag, 'name')) ? prev : null
}
/** 故事还是一条直线时，新场景自动接在前一场后面。有了分支就猜不准，留给作者接。 */
export function autoJoin(p: Project, docs: Docs, r: SceneRef): [Docs, SceneRef | null] {
  const edges = buildEdges(docs)
  const prev = joinPoint(p, docs, r)
  const start = docs.get(p.chapters[0].file)?.scenes[0]
  if (!prev || !start || edges.some((e) => e.kind === 'choice' || e.label)) return [docs, null]
  if (unreachable(docs, { file: p.chapters[0].file, scene: start.id }, edges).some((x) => same(x, prev))) return [docs, null]
  return [setNext(docs, prev, { file: r.file, id: r.scene }), prev]
}
/** 在一场后面插进新的一场：原来接着的场景改由新的一场来接。 */
export function insertAfter(docs: Docs, from: SceneRef, title: string): [Docs, SceneRef] {
  const [made, ref] = addScene(docs, from.file, title, from.scene)
  const end = sceneEnd(getScene(made, from)!)
  const old = end.kind === 'jump' ? { file: attr(end.tag, 'storage') || from.file, id: attr(end.tag, 'target') ?? '' } : null
  const kept = old && getScene(made, { file: old.file, scene: old.id }) ? setNext(made, ref, old) : made
  return [setNext(kept, from, { file: ref.file, id: ref.scene }), ref]
}

export function setChoiceTarget(docs: Docs, r: SceneRef, block: number, item: number, to: { file: string; id: string } | null): Docs {
  return mapScene(docs, r, (s, eol) => {
    const b = s.blocks[block]
    if (b?.type !== 'choice') return s
    return { ...s, blocks: s.blocks.with(block, makeChoice(b.items.with(item, { tag: withTarget(b.items[item].tag, to, r.file), raw: null }), eol, b.lead, b.end)) }
  })
}

// ------------------------------------------------------------------ 场景和章节

const allIds = (docs: Docs) => [...docs.values()].flatMap((d) => d.scenes.map((s) => s.id))

/** 新场景是空的，只带着“结束作品”，这样不会误接到文件里排在后面的场景。flows：前一场就是要顺着演进来的。 */
export function addScene(docs: Docs, file: string, title: string, after?: string, blocks?: (eol: string) => Block[], flows = false): [Docs, SceneRef] {
  const doc = docs.get(file)!
  const id = newSceneId(allIds(docs))
  const body = blocks?.(doc.eol) ?? [makeTags([{ name: '结束作品', attrs: [] }], doc.eol)]
  const scene = makeScene(id, title, body, doc.eol)
  const at = after ? doc.scenes.findIndex((s) => s.id === after) + 1 : doc.scenes.length
  const base = flows ? docs : sealed(docs, file, at)
  return [setDoc(base, file, { ...doc, scenes: base.get(file)!.scenes.toSpliced(at, 0, scene) }), { file, scene: id }]
}

/** 在第 at 个位置插入场景前，把前一场“自然往下走”写成明确的去处，免得走进新插入的场景。 */
function sealed(docs: Docs, file: string, at: number): Docs {
  const doc = docs.get(file)!
  const prev = doc.scenes[at - 1]
  if (!prev || sceneEnd(prev).kind !== 'fall') return docs
  const next = doc.scenes[at]
  // 本来是最后一场，没写去处就是作品到此结束
  return setNext(docs, { file, scene: prev.id }, next ? { file, id: next.id } : null)
}

/** 照样再来一场，排在原来那一场后面。演完去的地方一样，但还没有哪一场接到它。 */
export function copyScene(docs: Docs, r: SceneRef): [Docs, SceneRef] {
  const [made, ref] = addScene(docs, r.file, `${getScene(docs, r)!.title} 副本`, r.scene)
  return [mapScene(made, ref, (s, eol) => ({ ...s, blocks: endLine(getScene(made, r)!.blocks, eol) })), ref]
}

/** 删除场景。指向它的选项和跳转会留空，由体检提醒。 */
export function removeScene(docs: Docs, r: SceneRef): Docs {
  const doc = docs.get(r.file)!
  const at = doc.scenes.findIndex((s) => s.id === r.scene)
  const next = doc.scenes[at + 1]
  let out = docs
  // 前一场原来自然走进这一场，删掉后不要走进更后面的场景
  const prev = doc.scenes[at - 1]
  if (prev && next && sceneEnd(prev).kind === 'fall') out = setNext(out, { file: r.file, scene: prev.id }, null)
  const dead = buildEdges(docs).filter((e) => e.to && e.to.file === r.file && e.to.scene === r.scene && e.kind !== 'next')
  for (const from of new Map(dead.map((e) => [e.from.file + e.from.scene, e.from])).values()) {
    const hits = (t: Tag) => (attr(t, 'storage') || from.file) === r.file && attr(t, 'target') === r.scene
    out = mapScene(out, from, (s, eol) => ({
      ...s,
      blocks: s.blocks.map((b) => {
        if (b.type === 'choice' && b.items.some((i) => hits(i.tag))) return makeChoice(b.items.map((i) => (hits(i.tag) ? { tag: withTarget(i.tag, null, from.file), raw: null } : i)), eol, b.lead, b.end)
        if (b.type === 'tags' && b.tags.some((t) => t.name === 'jump' && hits(t))) return makeTags(b.tags.map((t) => (t.name === 'jump' && hits(t) ? (attr(t, 'cond') === undefined ? { name: '结束作品', attrs: [] } : withTarget(t, null, from.file)) : t)), eol, b.lead)
        return b
      }),
    }))
  }
  const now = out.get(r.file)!
  return setDoc(out, r.file, { ...now, scenes: now.scenes.filter((s) => s.id !== r.scene) })
}

export const retitleScene = (docs: Docs, r: SceneRef, title: string): Docs => mapScene(docs, r, (s, eol) => renameScene(s, title, eol))

/** 旧版本给新场景自带的提示句，作者还没改。 */
export const isStarter = (b: Block) => b.type === 'line' && b.parts.length === 1 && 'text' in b.parts[0] && ['在这里写下第一句话。', '在这里接着写。'].includes(b.parts[0].text.trim())

/** 新作品、新章节自带的开场，还没有写过东西。 */
const untouched = (s: Scene) =>
  s.blocks.every((b) => (b.type === 'line' ? b.speaker === null && (isStarter(b) || !b.parts.some((p) => !('text' in p) || p.text.trim())) : b.type === 'tags' && b.tags.every((t) => t.name === 'initscene' || t.name === '结束作品')))

/** 把稿子接在一个章节后面：几场依次相接，最后一场收尾。章节还是空的就直接从开场写起。 */
export function addDraft(docs: Docs, file: string, scenes: { title: string; lines: { speaker: string | null; display?: string; text: string }[] }[]): [Docs, SceneRef] {
  const doc = docs.get(file)!
  const lines = (i: number) => scenes[i].lines.map((l) => makeLine(l.speaker, l.display ?? null, [{ text: l.text }], doc.eol))
  const ending = (i: number) => (i === scenes.length - 1 ? [makeTags([{ name: '结束作品', attrs: [] }], doc.eol)] : [])
  const only = doc.scenes.length === 1 && untouched(doc.scenes[0]) ? doc.scenes[0] : null
  let out = docs
  let first: SceneRef | undefined
  scenes.forEach((s, i) => {
    let ref: SceneRef
    if (!i && only) {
      ref = { file, scene: only.id }
      const start = only.blocks.filter((b) => b.type === 'tags' && b.tags.some((t) => t.name === 'initscene'))
      out = mapScene(retitleScene(out, ref, s.title), ref, (x) => ({ ...x, blocks: [...start, ...lines(i), ...ending(i)], tail: doc.eol }))
    } else [out, ref] = addScene(out, file, s.title, undefined, () => [...lines(i), ...ending(i)], i > 0)
    first ??= ref
  })
  return [out, first!]
}

export function addChapter(p: Project, docs: Docs, title: string): [Project, Docs, SceneRef] {
  let n = p.chapters.length + 1
  while (p.chapters.some((c) => c.file === `ch${n}.ks`)) n++
  const file = `ch${n}.ks`
  const eol = '\r\n'
  const id = newSceneId(allIds(docs))
  const scene = makeScene(id, '开场', [makeTags([{ name: 'initscene', attrs: [] }], eol), makeTags([{ name: '结束作品', attrs: [] }], eol)], eol)
  return [{ ...p, chapters: [...p.chapters, { file, title }] }, new Map([...docs, [file, { preamble: '', scenes: [scene], eol }]]), { file, scene: id }]
}

/** 光标所在位置把场景切成两场，前一场接到后一场。 */
export function splitScene(docs: Docs, r: SceneRef, block: number, title: string): [Docs, SceneRef] {
  const s = getScene(docs, r)!
  const id = newSceneId(allIds(docs))
  const doc = docs.get(r.file)!
  const at = doc.scenes.findIndex((x) => x.id === r.scene)
  const head: Scene = { ...s, blocks: [...endLine(s.blocks.slice(0, block), doc.eol), makeTags([{ name: 'jump', attrs: [{ name: 'target', value: id }] }], doc.eol)], tail: doc.eol }
  const rest = s.blocks.slice(block)
  const next: Scene = { ...makeScene(id, title, rest.length ? rest : [makeTags([{ name: '结束作品', attrs: [] }], doc.eol)], doc.eol), tail: s.tail }
  return [setDoc(docs, r.file, { ...doc, scenes: doc.scenes.toSpliced(at, 1, head, next) }), { file: r.file, scene: id }]
}

// ------------------------------------------------------------------ 改名

/** 对全部标签做替换；没有变化的段落保留原文。 */
export function mapTags(docs: Docs, fn: (t: Tag) => Tag): Docs {
  const one = (d: KsDoc): KsDoc => {
    let changed = false
    const scenes = d.scenes.map((s) => {
      let touched = false
      const blocks = s.blocks.map((b): Block => {
        if (b.type === 'tags') {
          const tags = b.tags.map(fn)
          if (tags.every((t, i) => t === b.tags[i])) return b
          touched = true
          return makeTags(tags, d.eol, b.lead)
        }
        if (b.type === 'choice') {
          const items = b.items.map((i): ChoiceItem => {
            const t = fn(i.tag)
            return t === i.tag ? i : { tag: t, raw: null }
          })
          if (items.every((t, i) => t === b.items[i])) return b
          touched = true
          return makeChoice(items, d.eol, b.lead, b.end)
        }
        if (b.type === 'line') {
          const parts = b.parts.map((p): Part => {
            if (!('tag' in p)) return p
            const t = fn(p.tag)
            return t === p.tag ? p : { tag: t, raw: formatTag(t) }
          })
          if (parts.every((t, i) => t === b.parts[i])) return b
          touched = true
          return makeLine(b.speaker, b.display, parts, d.eol, b.lead)
        }
        return b
      })
      if (!touched) return s
      changed = true
      return { ...s, blocks }
    })
    return changed ? { ...d, scenes } : d
  }
  return new Map([...docs].map(([f, d]) => [f, one(d)]))
}

const mapAttrs = (t: Tag, fn: (a: Attr) => Attr): Tag => {
  const attrs = t.attrs.map(fn)
  return attrs.every((a, i) => a === t.attrs[i]) ? t : { ...t, attrs }
}

export function renameCharacter(docs: Docs, from: string, to: string): Docs {
  const tagged = mapTags(docs, (t) => (t.name === from ? { ...t, name: to } : t))
  return new Map(
    [...tagged].map(([f, d]) => [
      f,
      { ...d, scenes: d.scenes.map((s) => (s.blocks.some((b) => b.type === 'line' && b.speaker === from) ? { ...s, blocks: s.blocks.map((b) => (b.type === 'line' && b.speaker === from ? makeLine(to, b.display, b.parts, d.eol, b.lead) : b)) } : s)) },
    ]),
  )
}
/** 把以“名字：”开头、现在还算旁白的句子交给这个人来说。返回改了几句。 */
export function claimLines(docs: Docs, name: string): { docs: Docs; count: number } {
  let count = 0
  const next = new Map(
    [...docs].map(([f, d]) => {
      const scenes = d.scenes.map((s) => {
        let touched = false
        const blocks = s.blocks.map((b): Block => {
          const first = b.type === 'line' && b.speaker === null ? b.parts[0] : undefined
          const hit = first && 'text' in first ? speakerIn(first.text) : null
          if (b.type !== 'line' || hit?.name !== name) return b
          count++
          touched = true
          return makeLine(name, null, [...(hit.rest ? [{ text: hit.rest }] : []), ...b.parts.slice(1)], d.eol, b.lead)
        })
        return touched ? { ...s, blocks } : s
      })
      return [f, scenes.some((s, i) => s !== d.scenes[i]) ? { ...d, scenes } : d]
    }),
  )
  return { docs: count ? next : docs, count }
}
export const renameFace = (docs: Docs, character: string, from: string, to: string): Docs =>
  mapTags(docs, (t) => (t.name === character ? mapAttrs(t, (a) => (a.value === null && a.name === from ? { ...a, name: to } : a)) : t))
export const renameBackground = (docs: Docs, from: string, to: string): Docs => mapTags(docs, (t) => (t.name === from ? { ...t, name: to } : t))
export const renamePicture = (docs: Docs, from: string, to: string): Docs =>
  mapTags(docs, (t) => (showsPicture(t, from) ? withAttr(t, 'file', to) : t))
/** 这条指令是不是在用这张 CG。 */
export const showsPicture = (t: Tag, name: string) => ['ev', 'newlay', 'newlayer'].includes(t.name) && attr(t, 'file') === name
export function renameValue(docs: Docs, from: string, to: string): Docs {
  const re = new RegExp(`(?<![\\p{L}\\p{N}_.])f\\.${from}(?![\\p{L}\\p{N}_])`, 'gu')
  // 作者自己写的脚本和指令里也要跟着改
  const inCode = (b: Block): Block => {
    const raw = b.type === 'code' ? b.raw.replace(re, `f.${to}`) : b.raw
    return raw === b.raw ? b : { ...b, raw }
  }
  const coded = new Map([...docs].map(([f, d]) => [f, { ...d, preamble: d.preamble.replace(re, `f.${to}`), scenes: d.scenes.map((s) => ({ ...s, blocks: s.blocks.map(inCode) })) }]))
  return mapTags(coded, (t) =>
    mapAttrs(t, (a) => {
      const value = a.value?.replace(re, `f.${to}`)
      return value === undefined || value === a.value ? a : { ...a, value }
    }),
  )
}

/** 某个名字在剧本里用了几次。 */
export function countUses(docs: Docs, hit: (t: Tag) => boolean, speaker?: string): number {
  let n = 0
  for (const d of docs.values())
    for (const s of d.scenes)
      for (const b of s.blocks) {
        if (b.type === 'tags') n += b.tags.filter(hit).length
        else if (b.type === 'choice') n += b.items.filter((i) => hit(i.tag)).length
        else if (b.type === 'line') n += b.parts.filter((p) => 'tag' in p && hit(p.tag)).length + (speaker !== undefined && b.speaker === speaker ? 1 : 0)
      }
  return n
}
