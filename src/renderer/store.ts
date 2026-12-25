import { useMemo } from 'react'
import { create } from 'zustand'
import type { Bridge, Opened, PreviewState, Sounds } from '../core/api.ts'
import type { Hit } from '../core/find.ts'
import { check, type Issue } from '../core/check.ts'
import { getScene, sceneInfos, type Docs } from '../core/edit.ts'
import { insideIf } from '../core/flow.ts'
import type { SceneRef } from '../core/graph.ts'
import { distinct, parseKs, printKs, type Encoding, type KsDoc } from '../core/ks.ts'
import { autoLayout, nodeKey, type Point } from '../core/layout.ts'
import { locate, playRequest, wholeStory } from '../core/preview.ts'
import type { Project } from '../core/project.ts'
import type { Ctx } from '../core/tags.ts'
import { confirmBox } from './dialogs.tsx'

declare global {
  interface Window {
    krc: Bridge
  }
}
export const call = window.krc.call

export type Page = 'graph' | 'script' | 'roles' | 'assets' | 'values' | 'look'
interface Snap {
  project: Project
  docs: Docs
  layout: Record<string, Point>
}
export interface Toast {
  id: number
  text: string
  tone: 'info' | 'bad'
  /** 同一种提示只留最新的一条。 */
  tag?: string
  action?: { label: string; run: () => void }
}
interface State extends Snap {
  dir: string
  sounds: Sounds
  macros: string[]
  /** 可以直接运行，不用先问。 */
  trusted: boolean
  /** 带着现成角色的立绘。 */
  sample: boolean
  encodings: Record<string, Encoding>
  readonly: string[]
  page: Page
  at: SceneRef
  /** 剧本里光标所在的段落。 */
  cursor: number
  advanced: boolean
  dark: boolean
  past: Snap[]
  future: Snap[]
  saving: 'saved' | 'dirty' | 'saving' | 'error'
  preview: PreviewState
  onTop: boolean
  playing: { file: string; scene: string; block: number } | null
  progress: string
  exporting: string
  toasts: Toast[]
  dialog: null | 'check' | 'export' | 'import' | 'keys' | 'jump'
  /** 查找栏。swap：展开“替换为”；n 变了就把焦点放进输入框。 */
  find: { q: string; hit: Hit | null; swap: boolean; n: number } | null
  /** 起始页上正在新建或打开的作品。 */
  opening: string
  /** 手册里要展示的条目。 */
  entry: string
  /** 在外面被改过、等用户决定的剧本文件。 */
  conflict: string
  /** 上次没存上的原因。 */
  saveError: string
  /** 图片重新生成后递增，拼进地址里让缩略图刷新。 */
  stamp: number
  /** 请剧本把光标移到某一段。quiet：只滚过去，不抢焦点。 */
  jumpTo: { block: number; n: number; quiet?: boolean } | null
  /** 请角色页或素材页打开某一项，看完就清掉。 */
  focus: string
}

const dark = localStorage.getItem('dark')
export const useStore = create<State>(() => ({
  dir: '',
  project: null as unknown as Project,
  docs: new Map(),
  layout: {},
  sounds: { bgm: [], se: [], voice: [] },
  macros: [],
  trusted: false,
  sample: false,
  encodings: {},
  readonly: [],
  page: 'graph',
  at: { file: '', scene: '' },
  cursor: 0,
  advanced: false,
  dark: dark === null ? matchMedia('(prefers-color-scheme: dark)').matches : dark === '1',
  past: [],
  future: [],
  saving: 'saved',
  preview: 'off',
  onTop: localStorage.getItem('onTop') !== '0',
  playing: null,
  progress: '',
  exporting: '',
  toasts: [],
  dialog: null,
  find: null,
  opening: '',
  entry: '',
  conflict: '',
  saveError: '',
  stamp: 0,
  jumpTo: null,
  focus: '',
}))
const set = useStore.setState
const get = useStore.getState

// ------------------------------------------------------------------ 提示

let toastId = 0
export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action'], { tag, ms = tone === 'bad' || action ? 9000 : 4000 }: { tag?: string; ms?: number } = {}) {
  const id = ++toastId
  set((s) => ({ toasts: [...s.toasts.filter((t) => (tag ? t.tag !== tag : t.text !== text)), { id, text, tone, ...(tag ? { tag } : {}), ...(action ? { action } : {}) }].slice(-3) }))
  setTimeout(() => dismiss(id), ms)
}
/** 提示里的“撤销”只对刚做的那件事算数，之后又有改动就收起来。 */
const staleUndo = (s: State) => (s.toasts.some((t) => t.tag === 'undo') ? { toasts: s.toasts.filter((t) => t.tag !== 'undo') } : {})
export const toastUndo = (text: string) => toast(text, 'info', { label: '撤销', run: undo }, { tag: 'undo' })
export const dismiss = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
export const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'bad')
/** 执行一件可能失败的事，失败就告诉用户。 */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch (e) {
    fail(e)
    return undefined
  }
}

/** 在文件夹里显示作品里的文件，或最近列表里的作品。 */
export const reveal = (path: string) => attempt(() => call('reveal', path))

// ------------------------------------------------------------------ 改动与撤销

let mergeKey = ''
let mergeAt = 0
const LIMIT = 300

/** 这一章的文件只能查看：说一声，让动它的事都别做。 */
export const locked = (file = get().at.file): boolean => {
  if (!get().readonly.includes(file)) return false
  toast('这一章的文件只能查看，改不了', 'info', undefined, { tag: 'locked' })
  return true
}
/** 只能查看的文件存不回去，它们的改动不收，免得看着像是改好了。 */
function keepLocked(s: State, docs: Docs): Docs {
  const hit = s.readonly.filter((f) => docs.has(f) && s.docs.has(f) && docs.get(f) !== s.docs.get(f))
  if (!hit.length) return docs
  toast('有只能查看的剧本文件，里面没有跟着改', 'info', undefined, { tag: 'locked' })
  const out = new Map([...docs].map(([f, d]) => [f, hit.includes(f) ? s.docs.get(f)! : d]))
  return out.size === s.docs.size && [...out].every(([f, d]) => s.docs.get(f) === d) ? s.docs : out
}

/** 所有内容改动都走这里。merge 相同且间隔很短的改动合成一步撤销。outside：内容来自磁盘，只能查看的也照收。 */
export function change(patch: Partial<Snap> | ((s: State) => Partial<Snap>), merge = '', outside = false) {
  const s = get()
  const next = { ...(typeof patch === 'function' ? patch(s) : patch) }
  if (next.docs && !outside) {
    const docs = keepLocked(s, next.docs)
    if (docs !== next.docs && docs === s.docs && !next.project) return
    next.docs = docs
  }
  const was = s.docs
  const now = Date.now()
  const joined = merge !== '' && merge === mergeKey && now - mergeAt < 1200 && s.past.length > 0 && !s.future.length
  mergeKey = merge
  mergeAt = now
  set({
    ...staleUndo(s),
    ...next,
    past: joined ? s.past : [...s.past, { project: s.project, docs: s.docs, layout: s.layout }].slice(-LIMIT),
    future: [],
    saving: 'dirty',
  })
  fixAt(was)
  scheduleSave()
}
export const editDocs = (fn: (d: Docs) => Docs, merge?: string) => change((s) => ({ docs: fn(s.docs) }), merge)
export const editProject = (fn: (p: Project) => Project, merge?: string) => change((s) => ({ project: fn(s.project) }), merge)

/** 接下来的改动单独算一步撤销，不和刚打的字合在一起。 */
export const breakUndo = () => void (mergeKey = '')

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const s = get()
  const snap = s[from].at(-1)
  if (!snap) return
  mergeKey = ''
  set({ ...staleUndo(s), ...snap, [from]: s[from].slice(0, -1), [to]: [...s[to], { project: s.project, docs: s.docs, layout: s.layout }], saving: 'dirty' })
  fixAt(s.docs)
  scheduleSave()
}
export const undo = () => travel('past', 'future')
export const redo = () => travel('future', 'past')

/** 当前场景没了：只是改了编号就跟过去；被删或撤销了就到顶上来的那一场。 */
function fixAt(was: Docs) {
  const { docs, at, project } = get()
  if (getScene(docs, at)) return
  const [old, now] = [was.get(at.file)?.scenes ?? [], docs.get(at.file)?.scenes ?? []]
  const i = old.findIndex((s) => s.id === at.scene)
  if (i >= 0 && now.length) return set({ at: { file: at.file, scene: now[Math.min(i, now.length - 1)].id }, ...(old.length === now.length ? {} : { cursor: 0 }) })
  const file = docs.has(at.file) ? at.file : project.chapters[0]?.file
  const first = docs.get(file)?.scenes[0] ?? [...docs.values()][0]?.scenes[0]
  set({ at: { file, scene: first?.id ?? '' }, cursor: 0 })
}

// ------------------------------------------------------------------ 打开与保存

let saved: Snap | null = null
/** 图片已经按这份设定生成好了。 */
let rendered: Project | null = null
let timer: ReturnType<typeof setTimeout> | undefined

export function load(o: Opened) {
  const raw: Docs = new Map(o.project.chapters.map((c) => [c.file, parseKs(o.files[c.file].text)]))
  const docs: Docs = new Map([...raw].map(([f, d]) => [f, distinct(d)]))
  const twins = [...docs].some(([f, d]) => d !== raw.get(f) && !o.files[f].readonly)
  const snap = { project: o.project, docs, layout: o.layout }
  saved = { ...snap, docs: raw }
  rendered = o.project
  const file = o.project.chapters[0].file
  set({
    ...snap,
    dir: o.dir,
    sounds: o.sounds,
    macros: o.macros,
    trusted: o.trusted,
    sample: o.sample,
    encodings: Object.fromEntries(Object.entries(o.files).map(([f, x]) => [f, x.encoding])),
    readonly: Object.entries(o.files).filter(([, x]) => x.readonly).map(([f]) => f),
    page: [...docs.values()].reduce((n, d) => n + d.scenes.length, 0) > 1 ? 'graph' : 'script',
    at: { file, scene: docs.get(file)?.scenes[0]?.id ?? '' },
    cursor: 0,
    jumpTo: { block: Math.max(0, docs.get(file)?.scenes[0]?.blocks.findIndex((b) => b.type === 'line') ?? 0), n: Date.now() },
    past: [],
    future: [],
    saving: twins ? 'dirty' : 'saved',
    dialog: null,
    find: null,
    playing: null,
    preview: 'off',
  })
  if (twins) {
    scheduleSave()
    toast('剧本里有编号重复的场景，已经给后面的换了新编号')
  }
  for (const n of o.notes) toast(n, 'bad', undefined, { ms: 30000 })
  if (o.added.length) toast(`在别处加的 ${o.added.join('、')} 收进来了，各成一章`)
}
/** 离开作品之前先存好；存不上就让用户决定，不悄悄丢掉改动。 */
async function canLeave(): Promise<boolean> {
  // 正在填的那一格离开焦点才算填好
  ;(document.activeElement as HTMLElement | null)?.blur()
  // 存的时候又打了字，就再存一遍
  do await flush()
  while (get().saving === 'dirty')
  return get().saving !== 'error' || confirmBox({ title: '改动没能保存', text: `原因：${get().saveError}。请检查磁盘空间，或者关掉正在占用作品文件的程序再试。现在离开的话，最近的改动会丢掉。`, yes: '不保存，离开', bad: true })
}
/** 回到作品列表。返回 false 表示用户决定先不离开。 */
export async function closeWork(): Promise<boolean> {
  if (!(await canLeave())) return false
  await call('close')
  saved = rendered = null
  set({ dir: '', docs: new Map(), dialog: null, find: null })
  return true
}
/** 新建或打开一个作品，期间起始页显示正在忙。 */
export async function enter(what: string, fn: () => Promise<Opened | null>) {
  if (get().opening) return
  set({ opening: what })
  try {
    const o = await fn()
    if (o) load(o)
  } catch (e) {
    fail(e)
  }
  set({ opening: '' })
}
/** 选一个作品文件夹打开。手上的作品先存好、关掉。 */
export async function openFolder() {
  const d = await attempt(() => call('pickFolder', '选择作品文件夹'))
  if (!d) return
  // 选错了文件夹就留在手上的作品里
  if (get().dir && (!(await attempt(async () => (await call('check', d), true))) || !(await closeWork()))) return
  await enter(d, () => call('open', d))
}

const SAVE_DELAY = 700
/** 没存上隔多久再试。多半是网盘或杀毒软件暂时占着文件。 */
const RETRY_DELAY = 8000
function scheduleSave() {
  clearTimeout(timer)
  timer = setTimeout(() => void flush(), SAVE_DELAY)
}

let running: Promise<void> = Promise.resolve()
/** 把没存的都存好，并补齐要生成的图片。 */
export function flush(): Promise<void> {
  clearTimeout(timer)
  running = running.then(save, save)
  return running
}

async function save() {
  const s = get()
  if (!saved || !s.dir) return
  const before = saved
  if (before.project === s.project && before.docs === s.docs && before.layout === s.layout) return set({ saving: 'saved' }) // 改了又撤销，和存过的一样
  set({ saving: 'saving' })
  /** 每写好一样就记下，中途出错时才知道磁盘上已经是什么。 */
  const wrote = (patch: Partial<Snap>) => void (saved &&= { ...saved, ...patch })
  const docsWith = (file: string, doc?: KsDoc) => new Map([...saved!.docs, [file, doc]].filter((x): x is [string, KsDoc] => !!x[1]))
  try {
    for (const [file, doc] of s.docs) {
      if (before.docs.get(file) === doc || s.readonly.includes(file)) continue
      const text = printKs(doc)
      if (before.docs.has(file) && printKs(before.docs.get(file)!) === text) continue
      if (!(await call('saveChapter', file, text, s.encodings[file] ?? 'utf8-bom'))) {
        // 外面也改了同一个文件：以这里的为准会丢掉外面的改动，让用户选
        await conflict(file, text)
      }
      wrote({ docs: docsWith(file, doc) })
    }
    if (before.project !== s.project || [...before.docs.keys()].some((f) => !s.docs.has(f))) await call('saveProject', s.project)
    wrote({ project: s.project })
    for (const file of before.docs.keys()) {
      if (s.docs.has(file)) continue
      await call('removeChapter', file)
      wrote({ docs: docsWith(file) })
    }
    if (before.layout !== s.layout) await call('saveLayout', s.layout)
    saved = { project: s.project, docs: s.docs, layout: s.layout }
    set({ saveError: '' })
    // 剧本和设定已经存好了；图没画成只说一声，下次保存再画
    await reconcile(s.project).catch(fail)
    const now = get()
    const clean = now.project === s.project && now.docs === s.docs && now.layout === s.layout
    set({ saving: clean ? 'saved' : 'dirty' })
  } catch (e) {
    const saveError = (e instanceof Error ? e.message : String(e)).replace(/。$/, '')
    // 同一个原因只弹一次，后面自动再试不出声
    if (get().saveError !== saveError) fail(e)
    set({ saving: 'error', saveError })
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), RETRY_DELAY)
  }
}

let resolveConflict: ((mine: boolean) => void) | null = null
async function conflict(file: string, text: string) {
  set({ conflict: file })
  const mine = await new Promise<boolean>((r) => (resolveConflict = r))
  set({ conflict: '' })
  if (mine) await call('saveChapter', file, text, get().encodings[file] ?? 'utf8-bom', true)
  else await takeOutside()
}
export const answerConflict = (mine: boolean) => resolveConflict?.(mine)

/** 剧本在别的编辑器里改过：换成外面的内容（可以撤销）。 */
export async function takeOutside() {
  if (!get().dir) return
  const got = await attempt(() => call('changedOutside'))
  if (!got || !Object.keys(got).length) return
  const docs = new Map(get().docs)
  for (const [f, x] of Object.entries(got)) docs.set(f, distinct(parseKs(x.text)))
  // 在外面另存成能写的编码以后，这里也能接着改了
  set((s) => ({
    readonly: [...s.readonly.filter((f) => !got[f]), ...Object.keys(got).filter((f) => got[f].readonly)],
    encodings: { ...s.encodings, ...Object.fromEntries(Object.entries(got).map(([f, x]) => [f, x.encoding])) },
  }))
  change({ docs }, '', true)
  toastUndo('剧本在别的程序里改过，已经换成新的内容')
}
addEventListener('focus', () => {
  if (get().dir && get().saving === 'saved') void takeOutside()
})

/** 对照上次生成图片时的设定，只补做变了的部分。撤销和重做也靠它。 */
async function reconcile(p: Project) {
  const old = rendered
  if (!old || old === p) return
  await redraw(old, p)
  // 都画成了才算数，中途出错下次还会再画
  if (rendered === old) rendered = p
}
async function redraw(old: Project, p: Project) {
  const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
  if (old.theme.id !== p.theme.id || old.theme.accent !== p.theme.accent || old.theme.windowOpacity !== p.theme.windowOpacity) {
    await call('applyTheme', p, 'all')
    return set((s) => ({ stamp: s.stamp + 1 }))
  }
  for (const c of p.characters) if (!same(old.characters.find((x) => x.id === c.id), c)) await call('renderCharacter', p, c)
  for (const c of old.characters) if (!p.characters.some((x) => x.id === c.id)) await call('removeImages', c.id)
  for (const b of p.backgrounds) if (!same(old.backgrounds.find((x) => x.id === b.id), b)) await call('renderBackground', p, b.id)
  for (const b of old.backgrounds) if (!p.backgrounds.some((x) => x.id === b.id)) await call('removeImages', b.id)
  for (const c of old.pictures) if (!p.pictures.some((x) => x.name === c.name)) await call('removePicture', c.name)
  for (const c of p.pictures) if (!same(old.pictures.find((x) => x.name === c.name), c)) await call('renderPicture', p, c.name)
  const art = (q: Project) => [q.theme.titlePicture, q.backgrounds.find((b) => b.name === q.theme.titlePicture)?.originals.day, q.pictures.find((c) => c.name === q.theme.titlePicture)?.original]
  if (old.title !== p.title || !same(art(old), art(p))) await call('applyTheme', p, 'title')
  set((s) => ({ stamp: s.stamp + 1 }))
}

// ------------------------------------------------------------------ 预览

/** 播放和导出会运行作品里的脚本。别人的作品第一次要先问过。 */
export async function safeToRun(): Promise<boolean> {
  if (get().trusted) return true
  if (!(await confirmBox({ title: '这部作品信得过吗', text: '它不是在这台电脑上新建的。播放和导出会运行作品里带的脚本，和打开一个别人发来的程序一样。只看只改不受影响。', yes: '信得过，运行' }))) return false
  await call('trust')
  set({ trusted: true })
  return true
}

let playedDocs: Docs = new Map()
export async function playFrom(at: SceneRef, block: number) {
  const s = get()
  const scene = getScene(s.docs, at)
  if (!scene) return
  if (!scene.blocks.some((b) => b.type === 'line' || b.type === 'choice')) return toast('这一场还没有台词，写一句再播放吧')
  if (!(await safeToRun())) return
  if (insideIf(scene.blocks, block)) toast('这一句在“如果”里面，先当作剧情走到了这里来播放')
  playedDocs = s.docs
  await attempt(async () => {
    await flush()
    await call('play', playRequest(s.docs, at.file, at.scene, block, s.project.chapters[0].file))
  })
}
export async function playTitle() {
  if (!(await safeToRun())) return
  const s = get()
  playedDocs = s.docs
  await attempt(async () => {
    await flush()
    await call('play', { files: wholeStory(s.docs, s.project.chapters[0].file), title: true })
  })
}
export const stopPreview = () => attempt(() => call('stopPreview'))
export function setOnTop(on: boolean) {
  localStorage.setItem('onTop', on ? '1' : '0')
  set({ onTop: on })
  void call('setPreviewOnTop', on)
}
void call('setPreviewOnTop', get().onTop)

window.krc.on('preview', ({ state, error }) => {
  set({ preview: state })
  if (error) toast(`预览出错：${plainError(error)}`, 'bad')
})
window.krc.on('playing', (w) => set({ playing: w ? locate(playedDocs, w.file, w.scene, w.index) : null }))
window.krc.on('engineError', (e) => toast(`播放时出错：${plainError(e)}`, 'bad'))
window.krc.on('progress', (p) => (p === null ? set({ progress: '', exporting: '' }) : set(p.job === 'export' ? { exporting: p.text } : { progress: p.text })))
window.krc.on('closing', () => {
  window.krc.ready('busy')
  void canLeave().then((ok) => window.krc.ready(ok ? 'go' : 'stay'), () => window.krc.ready('go'))
})

/** 引擎的报错多半是英文，常见的换成人话。 */
export function plainError(e: string): string {
  const line = e.split('\n').map((l) => l.replace(/^\d\d:\d\d:\d\d\s*/, '').trim()).filter(Boolean)
  const text = line.join(' ')
  const file = /(?:File|storage)\s*[:=]\s*"?([\w.-]+\.ks)/i.exec(text)?.[1]
  const pick = [
    [/未找到 Member "([^"]+)"|member "([^"]+)" (?:does not exist|not found)/i, (m: RegExpExecArray) => `用到了没有定义的“${m[1] ?? m[2]}”`],
    [/tag\s*\/?\s*macro\s*"?([^"\s]+)"?.*(?:not exist|not found|undefined)/i, (m: RegExpExecArray) => `没有叫“${m[1]}”的指令`],
    [/cannot find storage[ :]*"?([^\s"]+)/i, (m: RegExpExecArray) => `找不到文件“${m[1]}”`],
  ] as const
  for (const [re, say] of pick) {
    const m = re.exec(text)
    if (m) return say(m) + (file ? `（${file}）` : '')
  }
  return text.slice(0, 160)
}

// ------------------------------------------------------------------ 供界面读取

export const useCtx = (): Ctx => {
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  const sounds = useStore((s) => s.sounds)
  const file = useStore((s) => s.at.file)
  return useMemo(() => ({ project, sounds, scenes: sceneInfos(docs, project), file }), [project, docs, sounds, file])
}
export const ctxNow = (): Ctx => {
  const { project, docs, sounds, at } = get()
  return { project, sounds, scenes: sceneInfos(docs, project), file: at.file }
}
/** 好几处都要看体检结果，剧本和设定没变就只算一次。 */
let checked: { by: unknown[]; list: Issue[] } = { by: [], list: [] }
const issuesOf = (...by: [Project, Docs, Sounds, string[]]): Issue[] => {
  if (by.some((x, i) => x !== checked.by[i])) checked = { by, list: check(...by) }
  return checked.list
}
export function useIssues(): Issue[] {
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  const sounds = useStore((s) => s.sounds)
  const macros = useStore((s) => s.macros)
  return useMemo(() => (project ? issuesOf(project, docs, sounds, macros) : []), [project, docs, sounds, macros])
}
/** 打开一个场景。不指定段落就停在第一句台词。 */
export function goTo(at: SceneRef, to?: number, page: Page = 'script', quiet = false) {
  const block = to ?? Math.max(0, getScene(get().docs, at)?.blocks.findIndex((b) => b.type === 'line') ?? 0)
  set({ at, cursor: block, page, dialog: null, jumpTo: { block, n: Date.now(), quiet } })
}

export function setLayout(moved: Record<string, Point>) {
  change((s) => ({ layout: { ...s.layout, ...moved } }))
}
export { autoLayout, nodeKey }
