// 往剧本里插入内容。各处的插入按钮、斜杠菜单和手册都走这里。
import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import { flushSync } from 'react-dom'
import { attr, formatTag, parseBlocks, partsText, readTag, type Block } from '../../core/ks.ts'
import { nameProblem } from '../../core/names.ts'
import { autoJoin, claimLines, getScene, sceneEnd, setNext, type Docs } from '../../core/edit.ts'
import type { SceneRef } from '../../core/graph.ts'
import { addBackground, addCharacter, addShiori, SHIORI, takenNames, type Project } from '../../core/project.ts'
import { insideIf } from '../../core/flow.ts'
import { speakerIn } from '../../core/import-text.ts'
import { blockRank, earlier, entrance, stageAt, type PaperRow } from '../../core/stage.ts'
import { ENTRIES, type Entry } from '../../core/tags.ts'
import { promptBox } from '../dialogs.tsx'
import { attempt, breakUndo, call, change, ctxNow, editDocs, locked, toast, useStore } from '../store.ts'
import { emptyLine, nodeOf } from './convert.ts'
import { openWhenShown } from './nodes.tsx'

/** 现在开着的剧本编辑器，和“在光标处插入源码”的办法。源码面板有焦点时由它接管。 */
export const active: { editor: Editor | null; insertSource: ((text: string) => void) | null; /** 把稿纸的光标放到某一段。 */ aim: ((block: number) => void) | null } = { editor: null, insertSource: null, aim: null }

/** 新建了一场之后：故事还是直线就接在前一场后面，并告诉作者。给 change 用，提示等改完再弹。 */
export function joined(p: Project, docs: Docs, ref: SceneRef): Docs {
  const [next, prev] = autoJoin(p, docs, ref)
  if (prev)
    queueMicrotask(() =>
      toast(`已接在“${getScene(next, prev)?.title}”后面`, 'info', { label: '不用接', run: () => editDocs((d) => setNext(d, prev, null)) }),
    )
  return next
}

/** 登记一个角色，之前写成“名字：……”的句子一起交给这个人。 */
export async function createCharacter(name: string) {
  const faces = name === SHIORI && useStore.getState().sample ? await attempt(() => call('sampleFaces')) : undefined
  let count = 0
  // 认领台词会改动稿纸，等它跟上了再往里插东西
  flushSync(() =>
    change((s) => {
      const claimed = claimLines(s.docs, name)
      count = claimed.count
      return { project: faces ? addShiori(s.project, faces) : addCharacter(s.project, name)[0], docs: claimed.docs }
    }),
  )
  toast(`已新建角色“${name}”${count ? `，之前写的 ${count} 句也认出来了` : ''}`)
}
/** use 在登记之前先拿到名字，那时剧本里的位置还没变。 */
export async function newCharacter(use?: (name: string) => void, value = ''): Promise<string | null> {
  const { project } = useStore.getState()
  const name = await promptBox({ title: '新角色', label: '名字', value, yes: '新建', hint: '先用占位立绘，以后再换成自己的图。', problem: (v) => nameProblem(v, takenNames(project)) })
  if (name) {
    use?.(name)
    await createCharacter(name)
  }
  return name
}
export async function newBackground(): Promise<string | null> {
  const { project } = useStore.getState()
  const name = await promptBox({ title: '新背景', label: '地点名', yes: '新建', hint: '比如“教室”。先用占位图，以后再换。', problem: (v) => nameProblem(v, takenNames(project)) })
  if (name) change((s) => ({ project: addBackground(s.project, name)[0] }))
  return name
}
export async function newPicture(): Promise<string | null> {
  const { project } = useStore.getState()
  const name = await promptBox({ title: '新 CG', label: '名字', yes: '新建', hint: '先用占位图，以后再换。', problem: (v) => nameProblem(v, project.pictures.map((p) => p.name)) })
  if (name) change((s) => ({ project: { ...s.project, pictures: [...s.project.pictures, { name }] } }))
  return name
}

/** 选声音文件加进作品，返回新加的第一个。 */
export async function newSound(kind: 'bgm' | 'se'): Promise<string | undefined> {
  const old = useStore.getState().sounds[kind]
  const sounds = await attempt(() => call('importSounds', kind))
  if (sounds) useStore.setState({ sounds })
  return sounds?.[kind].find((n) => !old.includes(n))
}

/** 光标这句是谁说的；停在空行上就看上面几句里谁说了话却还没上场。 */
function whoSays(blocks: Block[], cursor: number, off: (n: string) => boolean, p: Project): string | null {
  const nameOf = (b: Block) => {
    if (b.type !== 'line') return null
    const n = b.speaker ?? speakerIn(partsText(b.parts))?.name ?? null
    return n && !p.notNames?.includes(n) ? n : null
  }
  const b = blocks[cursor]
  const own = b && nameOf(b)
  if (own) return own
  if (b?.type === 'line') return null
  for (let k = cursor - 1; k >= 0 && blocks[k].type === 'line'; k--) {
    const n = nameOf(blocks[k])
    if (n && off(n)) return n
  }
  return null
}

/** 词典条目写进源码的内容；缺角色、背景这类东西时先让用户建一个。 */
export async function sourceOf(e: Entry): Promise<string | null> {
  const ready = () => (e.insert ? e.insert(ctxNow()) : e.example)
  if (e.id === 'char') {
    const { docs, at, cursor } = useStore.getState()
    const { project } = ctxNow()
    const now = stageAt(project, docs, at, cursor)
    const off = (n: string) => !now.actors.some((a) => a.name === n)
    const says = whoSays(getScene(docs, at)?.blocks ?? [], cursor, off, project)
    const who = project.characters.find((c) => c.name === says) ?? (says ? undefined : (project.characters.find((c) => off(c.name)) ?? project.characters[0]))
    // 说话的人还没登记，就拿这个名字新建
    const name = who?.name ?? (await newCharacter(undefined, says ?? ''))
    const made = ctxNow().project.characters.find((c) => c.name === name)
    return made ? entrance(now, made) : null
  }
  const first = ready()
  if (first) return first
  if (e.id === 'bg') return (await newBackground()) && ready()
  if (e.id === 'ev') return (await newPicture()) && ready()
  if (e.id === 'set') return '[eval exp=""]'
  if (e.id === 'bgm' || e.id === 'se') {
    toast(e.id === 'bgm' ? '还没有音乐，先选一个声音文件' : '还没有音效，先选一个声音文件')
    await newSound(e.id)
    return ready() || null
  }
  return null
}

/** 在光标处插入一个条目。独占一行的放在当前行前后，夹在台词里的放在光标处。quiet：不打开表单，光标留在下一行接着写。 */
export async function insertEntry(e: Entry, quiet = false) {
  if (locked()) return
  // 一场的去处在稿纸最下面选；只有“如果”里面的才写成卡片
  const { docs, at, cursor } = useStore.getState()
  if (!active.insertSource && (e.id === 'jump' || e.id === 'ending') && !insideIf(getScene(docs, at)?.blocks ?? [], cursor)) return pointAtNext(e.id === 'ending')
  const source = e.id === 'choice' ? '[seladd text=""]\n[seladd text=""]\n[select]' : await sourceOf(e)
  const now = useStore.getState()
  // 声音要转换一会儿，这期间接着写了别处，就别插到新的光标那里
  if (source && (e.id === 'bgm' || e.id === 'se') && (now.at !== at || now.cursor !== cursor || now.docs !== docs)) return toast('声音已经加进素材。你已经在写别处了，要用时再插入一次就好')
  if (source) insertSource(source, e.inline ? e : undefined, quiet)
}
function pointAtNext(end: boolean) {
  const { docs, at } = useStore.getState()
  const { kind } = sceneEnd(getScene(docs, at)!)
  if (kind === 'choice') return toast('玩家选完就离开这一场了，去处在每个选项后面选')
  if (kind === 'stop') return toast('这一场的每条路都已经写了去处')
  if (end) editDocs((d) => setNext(d, at, null))
  requestAnimationFrame(() => {
    const foot = document.querySelector<HTMLElement>('.scene-foot')
    if (!foot) return toast('先写一句，再决定演完去哪')
    foot.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    foot.classList.remove('flash')
    requestAnimationFrame(() => foot.classList.add('flash'))
    foot.querySelector<HTMLElement>('select')?.focus({ preventScroll: true })
  })
}
/** 稿纸旁边的按钮说的是第 block 段那一行：焦点还在源码里时，先回到稿纸上的那一行再做。 */
export function onPaper(block: number, run: () => void) {
  if (active.insertSource) {
    active.insertSource = null
    active.aim?.(block)
  }
  run()
}
/** 在这一场最后加一条“数值够了才走”的去处；不够就走稿纸最下面选的那条。 */
export function insertBranch() {
  const { editor } = active
  const v = useStore.getState().project.values[0]
  if (!editor || !v) return
  active.insertSource = null
  editor.view.dispatch(editor.state.tr.setSelection(Selection.atEnd(editor.state.doc)))
  insertSource(`[jump cond="${v.kind === 'flag' ? `f.${v.name}` : `f.${v.name} >= 1`}"]`)
}
export const entryById = (id: string) => ENTRIES.find((e) => e.id === id)!

export function insertSource(source: string, inline?: Entry, quiet = false) {
  if (locked()) return
  if (active.insertSource) return active.insertSource(inline?.closing && !source.includes(inline.closing) ? `${firstTag(source)}${inline.closing}` : source)
  const editor = active.editor
  if (!editor) return toast('先打开一个场景，再插入')
  if (inline) return insertInline(editor, inline)
  const { blocks } = parseBlocks(source.replace(/\r\n|\n/g, '\r\n').replace(/([^\n])$/, '$1\r\n'))
  insertBlocks(editor, blocks, source.startsWith('[if '), quiet)
}
const firstTag = (s: string) => /\[[^\]]+\]/.exec(s)?.[0] ?? s

function insertInline(editor: Editor, e: Entry) {
  const { state } = editor
  const { from, to, $from } = state.selection
  if ($from.parent.type.name !== 'line') return toast('把光标放在台词里，再插入文字效果')
  const make = (raw: string) => state.schema.nodes.fx.create({ tag: readTag(raw, 1, ']')!.tag, raw })
  const open = e.insert?.(ctxNow()) ?? `[${e.names[0]}]`
  const raw = e.id === 'ruby' ? formatTag({ name: 'ruby', attrs: [{ name: 'text', value: '读音' }] }) : open
  const tr = state.tr
  if (e.closing) {
    tr.insert(to, make(e.closing)).insert(from, make(raw))
    tr.setSelection(TextSelection.create(tr.doc, from + 1, to + 1))
  } else {
    tr.insert(from, make(raw))
    tr.setSelection(TextSelection.create(tr.doc, from + 1))
  }
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}

export function insertBlocks(editor: Editor, blocks: Block[], spaced = false, quiet = false) {
  breakUndo()
  const { state } = editor
  const { schema, doc } = state
  const sel = state.selection
  const i = sel.$from.depth ? sel.$from.index(0) : doc.resolve(sel.from).index()
  const node = doc.childCount > i ? doc.child(i) : null
  let start = 0
  for (let k = 0; k < i; k++) start += doc.child(k).nodeSize
  // 光标在空行上就插在它前面（空行留着接着写）；停在一句的最前面也插在前面，否则插在这一行后面。
  // 背景、人物这些要配合这句话的，总是放在它前面：玩家读到这句时画面已经布置好了
  const blank = node?.type.name === 'line' && !node.content.size && node.attrs.speaker === null
  // 选中的是一场的收尾：插在它前面，后面的内容演不到
  const front = sel.empty && sel.$from.depth > 0 && sel.$from.parentOffset === 0 && node?.type.name === 'line'
  const { project } = useStore.getState()
  const rank = Math.min(...blocks.map((b) => blockRank(b, project)))
  const before = !blank && (isEnd(node) || front || (rank >= 0 && node?.type.name === 'line')) && !blocks.some(ends)
  let at = blank || !node || before ? start : start + node.nodeSize
  // 先写了台词才加背景和人物：放到该出现的地方，并告诉作者
  const tag = blocks[0].type === 'tags' && blocks.length === 1 ? blocks[0].tags[0] : null
  const row = doc.resolve(at).index()
  const { docs, at: ref, cursor } = useStore.getState()
  if (tag && (rank === 0 || rank === 1) && !insideIf(getScene(docs, ref)?.blocks ?? [], cursor)) {
    const rows: PaperRow[] = []
    doc.forEach((n) => {
      const src = n.attrs.src as Block | null
      rows.push({ line: n.type.name === 'line', blank: !n.content.size, speaker: (n.attrs.speaker as string | null | undefined) ?? null, opens: n.type.name === 'card' && src?.type === 'tags' && src.tags.some((t) => t.name === 'if') })
    })
    const to = earlier(rows, row, tag, stageAt(project, docs, ref, cursor), project)
    if (to < row) {
      at = 0
      for (let k = 0; k < to; k++) at += doc.child(k).nodeSize
      const rest = doc.childCount - row
      toast(rank ? `“${tag.name}”放在了${tag.name}开口之前` : `“${tag.name}”放在了第一句前面，一开始就能看到`, 'info', { label: '放在光标这里', run: () => moveCard(editor, tag.name, rest) })
    }
  }
  // 背景排到同一处的人物前面：先有地方，再站人
  if (rank === 0) {
    let pos = at
    for (let k = doc.resolve(at).index() - 1; k >= 0; k--) {
      const r = blockRank(doc.child(k).type.name === 'card' ? (doc.child(k).attrs.src as Block) : null, project)
      if (r < 1) break
      pos -= doc.child(k).nodeSize
      if (r === 1) at = pos
    }
  }
  const list = blocks.flatMap((b, k) => (spaced && k ? [emptyLine(), nodeOf(b)] : [nodeOf(b)]))
  if (!blank && at === doc.content.size && !blocks.some(ends)) list.push(emptyLine())
  const nodes = list.map((j) => schema.nodeFromJSON(j))
  const first = blocks[0]
  if (!quiet && first.type === 'tags' && needsForm(first)) openWhenShown(first)
  const tr = state.tr.insert(at, nodes)
  // 选项、跳转、结束都是一场的收尾：后面只剩旧的收尾时换掉它，留着也演不到
  if (blocks.some(ends)) {
    const rest: { pos: number; size: number; blank: boolean; end: boolean }[] = []
    tr.doc.forEach((n, pos) => {
      if (pos < at + nodes.reduce((s, x) => s + x.nodeSize, 0)) return
      rest.push({ pos, size: n.nodeSize, blank: n.type.name === 'line' && !n.content.size && n.attrs.speaker === null, end: isEnd(n) })
    })
    if (rest.some((r) => r.end) && rest.every((r) => r.end || r.blank)) for (const r of rest.toReversed()) if (r.end) tr.delete(r.pos, r.pos + r.size)
    // 后面的空行也不留：在那里写什么玩家都看不到
    if (rest.length && rest.every((r) => r.end || r.blank)) tr.delete(tr.doc.content.size - rest.filter((r) => r.blank).reduce((s, r) => s + r.size, 0), tr.doc.content.size)
  }
  tr.setSelection(first.type === 'line' ? TextSelection.near(tr.doc.resolve(at + 1)) : quiet ? TextSelection.near(tr.doc.resolve(at + nodes.reduce((s, x) => s + x.nodeSize, 0))) : NodeSelection.create(tr.doc, at))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  if (first.type === 'choice') requestAnimationFrame(() => editor.view.dom.querySelector<HTMLInputElement>('.ProseMirror-selectednode .choice-text')?.focus())
}
/** 选着一张卡片时，把光标挪到它后面的空行（没有就加一行）；收尾的卡片后面演不到，挪到前面。 */
export function besideCard(view: Editor['view']) {
  const { selection, doc, schema, tr } = view.state
  if (!(selection instanceof NodeSelection) || !['card', 'choice', 'code', 'note'].includes(selection.node.type.name)) return
  const at = isEnd(selection.node) ? selection.from : selection.to
  const next = at === selection.to ? doc.nodeAt(at) : null
  if (next?.type.name !== 'line' || next.content.size || next.attrs.speaker !== null) tr.insert(at, schema.nodeFromJSON(emptyLine()))
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())
}
/** 把刚放到上面去的那张卡片挪回光标原来的地方：它后面剩 rest 行。 */
function moveCard(editor: Editor, name: string, rest: number) {
  if (editor.isDestroyed) return
  const { doc, tr } = editor.state
  let from = -1
  let to = -1
  doc.forEach((n, pos, i) => {
    const src = n.attrs.src as Block | null
    if (from < 0 && n.type.name === 'card' && src?.type === 'tags' && src.tags[0].name === name) from = pos
    if (i === doc.childCount - rest) to = pos
  })
  if (from < 0) return
  if (to < 0) to = doc.content.size
  const card = doc.nodeAt(from)!
  breakUndo()
  tr.delete(from, from + card.nodeSize)
  const pos = tr.mapping.map(to)
  editor.view.dispatch(tr.insert(pos, card).setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView())
  editor.view.focus()
}
const ends = (b: Block) => b.type === 'choice' || (b.type === 'tags' && b.tags.some((t) => t.name === '结束作品' || (t.name === 'jump' && attr(t, 'cond') === undefined)))
/** 剧本里的这一块是不是一场的收尾。 */
export const isEnd = (n: Node | null) => !!n && (n.type.name === 'card' || n.type.name === 'choice') && !!n.attrs.src && ends(n.attrs.src as Block)
const needsForm = (b: Extract<Block, { type: 'tags' }>) => b.tags.some((t) => t.attrs.length > 0 || ['闪白', '镜头推近', '画面变暗', '结束作品', 'jump'].includes(t.name)) && attr(b.tags[0], 'hide') === undefined
