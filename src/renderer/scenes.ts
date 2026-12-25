// 对场景和章节能做的事。故事图、大纲、快捷键和右键菜单都走这里。
import { addChapter, addScene, copyScene, getScene, insertAfter, removeScene, retitleScene, sceneEnd, sceneInfos } from '../core/edit.ts'
import type { SceneRef } from '../core/graph.ts'
import { COLUMN, nodeKey, type Point } from '../core/layout.ts'
import { confirmBox, promptBox } from './dialogs.tsx'
import { joined } from './script/insert.ts'
import { change, editDocs, editProject, goTo, locked, playFrom, reveal, toast, useStore } from './store.ts'
import type { MenuItem } from './ui.tsx'

const get = useStore.getState
/** 新做好的一场：开着故事图就在图上选中它，否则直接打开来写。 */
const show = (ref: SceneRef) => (get().page === 'graph' ? useStore.setState({ at: ref, cursor: 0 }) : goTo(ref))

export async function newScene(file = get().at.file) {
  if (locked(file)) return
  const title = await promptBox({ title: '新场景', label: '场景标题', yes: '新建' })
  if (!title) return
  let made: SceneRef | null = null
  change((s) => {
    const [docs, ref] = addScene(s.docs, file, title)
    made = ref
    return { docs: joined(s.project, docs, ref) }
  })
  show(made!)
}

export async function newChapter() {
  const n = get().project.chapters.length + 1
  const title = await promptBox({ title: '新章节', label: '章节名', yes: '新建', value: `第${['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'][n - 1] ?? n}章` })
  if (!title) return
  let made: SceneRef | null = null
  change((s) => {
    const [project, docs, ref] = addChapter(s.project, s.docs, title)
    made = ref
    return { project, docs: joined(project, docs, ref) }
  })
  show(made!)
}

/** 在一场后面接新的一场。spots 是故事图上各张卡现在的位置。 */
export async function followScene(from: SceneRef, spots?: Record<string, Point>) {
  if (locked(from.file)) return
  const title = await promptBox({ title: '接一个新场景', label: '场景标题', yes: '新建' })
  if (!title) return
  let made: SceneRef | null = null
  change((s) => {
    const [docs, ref] = insertAfter(s.docs, from, title)
    made = ref
    const layout = { ...s.layout, ...spots }
    const base = layout[nodeKey(from)]
    return { docs, layout: base ? { ...layout, [nodeKey(ref)]: { x: base.x + COLUMN, y: base.y } } : s.layout }
  })
  show(made!)
}

export async function renameScene(ref: SceneRef) {
  if (locked(ref.file)) return
  const title = await promptBox({ title: '改标题', label: '场景标题', yes: '改好了', value: getScene(get().docs, ref)?.title ?? '' })
  if (title) editDocs((d) => retitleScene(d, ref, title))
}

export function cloneScene(ref: SceneRef, spots?: Record<string, Point>) {
  if (locked(ref.file)) return
  let made: SceneRef | null = null
  change((s) => {
    const [docs, copy] = copyScene(s.docs, ref)
    made = copy
    const layout = { ...s.layout, ...spots }
    const base = layout[nodeKey(ref)]
    return { docs, layout: base ? { ...layout, [nodeKey(copy)]: { x: base.x + 30, y: base.y + 170 } } : s.layout }
  })
  show(made!)
  toast(`有了“${getScene(get().docs, made!)?.title}”，还没有哪一场接到它`)
}

/** 每一章至少留一场。 */
const canRemove = (ref: SceneRef) => (get().docs.get(ref.file)?.scenes.length ?? 0) > 1
export async function removeScenes(refs: SceneRef[]) {
  const { docs } = get()
  const list = refs.filter((r) => canRemove(r) && !locked(r.file))
  if (!list.length) return
  const lines = list.reduce((n, r) => n + (getScene(docs, r)?.blocks.filter((b) => b.type === 'line').length ?? 0), 0)
  const name = list.length === 1 ? `“${getScene(docs, list[0])?.title}”` : `${list.length} 个场景`
  if (await confirmBox({ title: '删除场景', text: `删除${name}和里面的 ${lines} 句台词？可以按 Ctrl+Z 撤销。`, yes: '删除', bad: true })) editDocs((d) => list.reduce(removeScene, d))
}

/** 按故事的先后往前或往后翻一场。 */
export function stepScene(by: 1 | -1) {
  const { docs, project, at, page } = get()
  const list = sceneInfos(docs, project)
  const to = list[list.findIndex((s) => s.file === at.file && s.id === at.scene) + by]
  if (to) goTo({ file: to.file, scene: to.id }, undefined, page === 'graph' ? 'graph' : 'script')
}

/** 一场的右键菜单。 */
export function sceneMenu(ref: SceneRef, spots?: () => Record<string, Point>): (MenuItem | null)[] {
  const scene = getScene(get().docs, ref)!
  const end = sceneEnd(scene).kind
  const fixed = get().readonly.includes(ref.file)
  // 这几个键只在故事图上对选中的一场有效
  const key = (hint: string) => (spots ? { hint } : {})
  return [
    { label: '打开剧本', icon: 'script', ...key('回车'), run: () => goTo(ref) },
    { label: '从这一场播放', icon: 'play', run: () => void playFrom(ref, 0) },
    null,
    { label: '在后面接一场', icon: 'plus', disabled: fixed || end === 'choice' || end === 'stop', run: () => void followScene(ref, spots?.()) },
    { label: '再来一份', icon: 'copy', ...key('Ctrl+D'), disabled: fixed, run: () => cloneScene(ref, spots?.()) },
    { label: '改标题', icon: 'edit', ...key('F2'), disabled: fixed, run: () => void renameScene(ref) },
    null,
    { label: '删除', icon: 'trash', ...key('Delete'), bad: true, disabled: fixed || !canRemove(ref), run: () => void removeScenes([ref]) },
  ]
}

/** 一章的右键菜单。 */
export function chapterMenu(file: string): (MenuItem | null)[] {
  const { project, docs } = get()
  const c = project.chapters.find((x) => x.file === file)!
  return [
    { label: '新场景', icon: 'plus', disabled: get().readonly.includes(file), run: () => void newScene(file) },
    { label: '改章节名', icon: 'edit', run: async () => {
      const title = await promptBox({ title: '改章节名', label: '章节名', yes: '改好了', value: c.title })
      if (title) editProject((p) => ({ ...p, chapters: p.chapters.map((x) => (x.file === file ? { ...x, title } : x)) }))
    } },
    { label: '在文件夹里显示', icon: 'folder', run: () => void reveal(`data/scenario/${file}`) },
    null,
    { label: '删除章节', icon: 'trash', bad: true, disabled: project.chapters.length < 2, run: async () => {
      if (await confirmBox({ title: '删除章节', text: `删除“${c.title}”和里面的 ${docs.get(file)?.scenes.length ?? 0} 场？可以按 Ctrl+Z 撤销。`, yes: '删除', bad: true }))
        change((s) => ({ project: { ...s.project, chapters: s.project.chapters.filter((x) => x.file !== file) }, docs: new Map([...s.docs].filter(([f]) => f !== file)) }))
    } },
  ]
}
