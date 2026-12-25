// 体检：找出会让游戏走不通、缺东西或报错的地方，用作者看得懂的话说出来。
import { isStarter, sceneInfos, type Docs } from './edit.ts'
import { speakerIn } from './import-text.ts'
import { buildEdges, markOf, tagsOf, unreachable, type SceneRef } from './graph.ts'
import { attr, type Block, type Tag } from './ks.ts'
import { ACTIONS, DISTANCES, isCommand, LEAVE, POSITIONS, RESERVED, TIMES, TRANSITIONS } from './names.ts'
import type { Project } from './project.ts'
import { targetOf, valuesIn, type Ctx } from './tags.ts'

export type Level = 'error' | 'warn' | 'todo'
export interface Issue {
  level: Level
  /** error 会让游戏出错或卡住；warn 能玩但多半不是本意；todo 是还没补的素材。 */
  text: string
  scene?: SceneRef
  block?: number
  /** 要去素材面板处理的问题。 */
  panel?: 'roles' | 'assets' | 'values'
  /** 面板里要打开的角色编号，或素材的哪一栏。 */
  item?: string
  /** 没有路线走到这一场。 */
  lost?: true
}

const COMMON = new Set([...POSITIONS, ...DISTANCES, ...ACTIONS].map((x) => x.name).concat(LEAVE))
const TIME_NAMES = new Set(TIMES.map((x) => x.name))
const TRANS_NAMES = new Set(TRANSITIONS.map((x) => x.name))
/** 引擎自带的、不需要值的写法。 */
const ENGINE_WORDS = /^[\x20-\x7e]+$/

export function check(p: Project, docs: Docs, sounds: Ctx['sounds'], extraNames: Iterable<string> = []): Issue[] {
  const out: Issue[] = []
  const scenes = sceneInfos(docs, p)
  const values = new Set(p.values.map((v) => v.name))
  const known = new Set([...RESERVED, ...extraNames, ...p.characters.map((c) => c.name), ...p.backgrounds.map((b) => b.name), ...p.pictures.map((c) => c.name)])
  const usedFaces = new Set<string>()
  const usedPictures = new Set<string>()
  const usedBackgrounds = new Set<string>()
  // 自由图层的名字也能当指令用
  for (const d of docs.values()) for (const s of d.scenes) for (const t of tagsOf(s.blocks)) if (['newlay', 'newlayer'].includes(t.name)) known.add(attr(t, 'name') ?? '')

  // 写成“老师：……”却没有这个角色，会整句当旁白念出来
  const strangers = new Map<string, number>()
  const named = (b: Block) => (b.type === 'line' && b.speaker === null && b.parts[0] && 'text' in b.parts[0] ? speakerIn(b.parts[0].text)?.name : undefined)
  for (const d of docs.values()) for (const s of d.scenes) for (const b of s.blocks) {
    const n = named(b)
    if (n) strangers.set(n, (strangers.get(n) ?? 0) + 1)
  }
  const roles = new Set(p.characters.map((c) => c.name))
  const marks = new Map([...docs].map(([f, d]) => [f, new Set(d.scenes.flatMap((s) => s.blocks.flatMap((b) => markOf(b) || [])))]))
  const notNames = new Set(p.notNames)

  p.chapters.forEach((ch, chapterIndex) => {
    const doc = docs.get(ch.file)
    if (!doc) return
    if (!doc.scenes.length) out.push({ level: 'error', text: `章节“${ch.title}”里一个场景也没有` })
    const ctx: Ctx = { project: p, sounds, scenes, file: ch.file }
    doc.scenes.forEach((s, si) => {
      const ref = { file: ch.file, scene: s.id }
      const add = (level: Level, text: string, block?: number, panel?: Issue['panel']) => out.push({ level, text, scene: ref, ...(block === undefined ? {} : { block }), ...(panel ? { panel } : {}) })
      if (si === 0 && chapterIndex > 0 && !s.blocks.some((b) => b.type === 'tags' && b.tags.some((t) => t.name === 'initscene')))
        add('warn', `章节“${ch.title}”开头没有“清空画面”，上一章的人物和背景会留下来`, 0)

      const goes = (t: Tag, what: string, block: number) => {
        const storage = attr(t, 'storage')
        if (storage === 'title.ks') return
        const id = attr(t, 'target')
        if (!storage && !id) return add('error', `${what}还没有去处`, block)
        const hit = targetOf(t, ctx)
        if (hit) {
          if (hit.file !== ch.file && !hit.first) add('warn', `${what}跳到了章节“${hit.chapter}”的中间，人物和背景可能接不上。请跳到那一章的第一个场景`, block)
        } else if (marks.get(storage ?? ch.file)?.has(id!)) return
        else add('error', `${what}的去处不存在（${storage ?? ''}${id ?? ''}）`, block)
      }
      const exp = (e: string | undefined, block: number) => {
        for (const v of valuesIn(e ?? '')) if (!values.has(v)) add('warn', `用到了没有登记的数值“${v}”`, block, 'values')
      }
      const look = (t: Tag, block: number) => {
        if (t.name === 'jump') goes(t, '跳转', block)
        if (['eval', 'if', 'elsif'].includes(t.name)) exp(attr(t, 'exp'), block)
        if (['if', 'elsif'].includes(t.name) && ['', 'true'].includes(attr(t, 'exp')?.trim() ?? '')) add('warn', '“如果”还没设置条件，现在总是演第一段', block)
        exp(attr(t, 'cond'), block)
        const trans = attr(t, 'trans')
        if (trans && !ENGINE_WORDS.test(trans) && !TRANS_NAMES.has(trans) && !known.has(trans)) add('error', `没有叫“${trans}”的变化方式`, block)
        const c = p.characters.find((x) => x.name === t.name)
        if (c) {
          for (const a of t.attrs) {
            if (a.value !== null || COMMON.has(a.name)) continue
            if (c.faces.some((f) => f.name === a.name)) usedFaces.add(`${c.id}/${a.name}`)
            else if (!ENGINE_WORDS.test(a.name) && !known.has(a.name)) add('error', `${c.name}没有“${a.name}”这个表情或动作`, block, 'roles')
          }
          if (!t.attrs.some((a) => a.value === null && c.faces.some((f) => f.name === a.name))) usedFaces.add(`${c.id}/${c.defaultFace}`)
          const v = attr(t, 'voice')
          if (v && !sounds.voice.includes(v)) add('error', `找不到语音“${v}”`, block, 'assets')
          return
        }
        const b = p.backgrounds.find((x) => x.name === t.name)
        if (b) {
          usedBackgrounds.add(b.id)
          for (const a of t.attrs) if (a.value === null && !TIME_NAMES.has(a.name) && !ENGINE_WORDS.test(a.name) && !known.has(a.name)) add('error', `背景“${b.name}”后面写的“${a.name}”不是时间`, block)
          return
        }
        if (t.name === 'ev' && attr(t, 'hide') === undefined) {
          const f = attr(t, 'file')
          if (!f) add('error', 'CG 还没选图片', block)
          else if (p.pictures.some((x) => x.name === f)) usedPictures.add(f)
          else if (!ENGINE_WORDS.test(f)) add('error', `没有叫“${f}”的 CG`, block, 'assets')
        }
        if (t.name === 'bgm' && attr(t, 'play') !== undefined && !sounds.bgm.includes(attr(t, 'play')!)) add('error', `找不到音乐“${attr(t, 'play') || '（没选）'}”`, block, 'assets')
        if (t.name === 'se' && attr(t, 'play') !== undefined && !sounds.se.includes(attr(t, 'play')!)) add('error', `找不到音效“${attr(t, 'play') || '（没选）'}”`, block, 'assets')
        if (!ENGINE_WORDS.test(t.name) && !known.has(t.name)) add('error', `不认识的指令“${t.name}”，是不是角色或背景改了名字？`, block)
      }

      let depth = 0
      /** 演到这里就离开这一场了，后面的内容看不到。 */
      let left = ''
      let told = false
      s.blocks.forEach((b, i) => {
        // 别处可以直接跳到场景中间的位置标记
        if (markOf(b)) left = ''
        if (left && !told && b.type !== 'note' && b.type !== 'code') {
          add('warn', `${left}后面还有内容，玩家永远看不到`, i)
          told = true
        }
        if (b.type === 'choice') {
          if (depth) add('error', '选项放在了“如果”里面，引擎不支持。请给单个选项加条件', i)
          left ||= '选项'
          for (const item of b.items) {
            const text = attr(item.tag, 'text')
            if (!text) add('error', '有一个选项没写文字', i)
            goes(item.tag, `选项“${text || '（空）'}”`, i)
            exp(attr(item.tag, 'eval'), i)
            exp(attr(item.tag, 'exp'), i)
          }
          if (b.items.every((x) => attr(x.tag, 'eval') !== undefined)) add('warn', '这组选项全都有条件，条件都不成立时玩家会卡住', i)
        } else if (b.type === 'tags') {
          for (const t of b.tags) {
            if (t.name === 'if') depth++
            else if (t.name === 'endif') {
              if (!depth) add('error', '多了一个“结束如果”', i)
              depth = Math.max(0, depth - 1)
            } else if ((t.name === 'else' || t.name === 'elsif') && !depth) add('error', '“否则”前面没有“如果”', i)
            look(t, i)
            if (!depth && ['jump', '结束作品'].includes(t.name) && attr(t, 'cond') === undefined) left ||= t.name === 'jump' ? '“去别的场景”' : '“结束作品”'
          }
        } else if (b.type === 'line') {
          for (const x of b.parts) if ('tag' in x) look(x.tag, i)
          if (b.speaker !== null && !b.parts.length) add('warn', `${b.speaker}的这句还没写内容，玩家看不到它`, i)
          const n = named(b)
          // 长一点又只出现一次的，更像普通句子
          if (n && !notNames.has(n) && (roles.has(n) || n.length <= 4 || strangers.get(n)! > 1)) add('warn', `“${n}：”开头的这句还是旁白。要让${n}来说，点到这一行按 Tab`, i)
        } else if (b.type === 'code' && b.reason === '没看懂的写法') add('error', '这一行写得不完整，引擎可能会报错', i)
      })
      if (depth) add('error', '“如果”没有用“结束如果”收尾', s.blocks.length - 1)
      if (!s.blocks.some((b) => b.type === 'line' || b.type === 'choice')) add('warn', '这一场还没有台词', 0)
      if (s.blocks.some(isStarter)) add('warn', '自带的提示句还没改，玩家会看到它')
    })
  })

  const first = p.chapters[0] && docs.get(p.chapters[0].file)?.scenes[0]
  if (first) {
    const files = new Map(p.chapters.flatMap((c) => (docs.has(c.file) ? [[c.file, docs.get(c.file)!] as const] : [])))
    for (const r of unreachable(files, { file: p.chapters[0].file, scene: first.id }, buildEdges(files)))
      out.push({ level: 'warn', text: '没有任何路线能走到这一场', scene: r, lost: true })
  }

  // 旧作品里可能有和引擎指令撞名的，新起名时已经拦住了
  const clash = (what: string, name: string, panel: 'roles' | 'assets', item: string) => isCommand(name) && out.push({ level: 'error', text: `${what}“${name}”和引擎的指令重名，画面上不会出现。请改个名字`, panel, item })
  for (const c of p.characters) {
    clash('角色', c.name, 'roles', c.id)
    for (const f of c.faces) clash(`${c.name}的表情`, f.name, 'roles', c.id)
  }
  for (const b of p.backgrounds) clash('背景', b.name, 'assets', 'backgrounds')

  for (const c of p.characters) {
    const miss = c.faces.filter((f) => !f.original && usedFaces.has(`${c.id}/${f.name}`)).map((f) => f.name)
    if (miss.length) out.push({ level: 'todo', text: `${c.name}还缺立绘：${miss.join('、')}`, panel: 'roles', item: c.id })
  }
  const need = (what: string, item: string, names: string[]) => names.length && out.push({ level: 'todo', text: `${what}：${names.join('、')}`, panel: 'assets', item })
  need('还缺背景图', 'backgrounds', p.backgrounds.filter((b) => !b.originals.day && usedBackgrounds.has(b.id)).map((b) => b.name))
  need('还缺 CG', 'pictures', p.pictures.filter((c) => !c.original && usedPictures.has(c.name)).map((c) => c.name))
  const rank = { error: 0, warn: 1, todo: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}
