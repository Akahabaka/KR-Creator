// 快捷键都登记在这里：按键分派、菜单和按钮上的提示、快捷键一览用的是同一份。
import { flush, openFolder, playFrom, playTitle, redo, reveal, toast, undo, useStore, attempt, call, closeWork, type Page } from './store.ts'
import { newChapter, newScene, stepScene } from './scenes.ts'

const get = useStore.getState
const set = useStore.setState

export interface Command {
  /** 第一个是正式的，写在提示里；其余是同样管用的别名。 */
  keys: string[]
  label: string
  run: () => void
  /** 没打开作品时也能用。 */
  anywhere?: boolean
  /** 焦点在普通输入框或源码里时，让它们自己处理。 */
  yields?: 'input' | 'code'
  /** 对话框开着也能用。 */
  always?: boolean
  /** 按住不放就接连执行。 */
  repeats?: boolean
}

export const NAV: { page: Page; label: string; icon: 'map' | 'script' | 'role' | 'image' | 'heart' | 'look' }[] = [
  { page: 'graph', label: '故事图', icon: 'map' },
  { page: 'script', label: '剧本', icon: 'script' },
  { page: 'roles', label: '角色', icon: 'role' },
  { page: 'assets', label: '素材', icon: 'image' },
  { page: 'values', label: '数值', icon: 'heart' },
  { page: 'look', label: '外观', icon: 'look' },
]

export async function zoom(step: 1 | -1 | 0) {
  const now = await attempt(() => call('zoom', step))
  if (now) toast(`界面大小 ${Math.round(now * 100)}%`, 'info', now === 1 ? undefined : { label: '恢复原大小', run: () => void zoom(0) }, { tag: 'zoom', ms: 2500 })
}
export const openFind = (swap = false) => {
  // 稿纸上选中的几个字直接拿来找
  const picked = getSelection()?.toString().trim() ?? ''
  const q = picked && picked.length < 40 && !picked.includes('\n') && document.activeElement?.closest('.script') ? picked : undefined
  set((s) => ({ find: { q: q ?? s.find?.q ?? '', hit: q === undefined ? (s.find?.hit ?? null) : null, swap: swap || (s.find?.swap ?? false), n: Date.now() } }))
}
/** 按 F3 找下一处，由查找栏登记。 */
export const finder: { step: ((by: 1 | -1) => void) | null } = { step: null }
const again = (by: 1 | -1) => () => (finder.step ? finder.step(by) : openFind())

export function toggleDark() {
  const { dark } = get()
  localStorage.setItem('dark', dark ? '0' : '1')
  set({ dark: !dark })
}
export const toggleAdvanced = () => set((s) => ({ advanced: !s.advanced, page: s.advanced || s.page === 'graph' ? s.page : 'script' }))
async function saveNow() {
  await flush()
  if (get().saving === 'saved') toast('已保存', 'info', undefined, { tag: 'saved', ms: 1500 })
}

const list = {
  zoomIn: { keys: ['Ctrl+=', 'Ctrl+Shift+='], label: '界面放大', run: () => void zoom(1), anywhere: true, always: true, repeats: true },
  zoomOut: { keys: ['Ctrl+-', 'Ctrl+Shift+-'], label: '界面缩小', run: () => void zoom(-1), anywhere: true, always: true, repeats: true },
  zoomReset: { keys: ['Ctrl+0'], label: '恢复原大小', run: () => void zoom(0), anywhere: true, always: true },
  fullScreen: { keys: ['F11'], label: '全屏', run: () => void call('fullScreen'), anywhere: true, always: true },
  keys: { keys: ['F1'], label: '快捷键一览', run: () => set({ dialog: 'keys' }), anywhere: true },
  open: { keys: ['Ctrl+O'], label: '打开作品文件夹', run: () => void openFolder(), anywhere: true },
  save: { keys: ['Ctrl+S'], label: '马上保存', run: () => void saveNow() },
  close: { keys: ['Ctrl+W'], label: '回到作品列表', run: () => void closeWork() },
  undo: { keys: ['Ctrl+Z'], label: '撤销', run: undo, yields: 'input', repeats: true },
  redo: { keys: ['Ctrl+Y', 'Ctrl+Shift+Z'], label: '重做', run: redo, yields: 'input', repeats: true },
  find: { keys: ['Ctrl+F', 'Ctrl+Shift+F'], label: '查找', run: () => openFind(), yields: 'code' },
  replace: { keys: ['Ctrl+H', 'Ctrl+Shift+H'], label: '替换', run: () => openFind(true), yields: 'code' },
  findNext: { keys: ['F3'], label: '下一处', run: again(1), yields: 'code', repeats: true },
  findPrev: { keys: ['Shift+F3'], label: '上一处', run: again(-1), yields: 'code', repeats: true },
  jump: { keys: ['Ctrl+P', 'Ctrl+G', 'Ctrl+Shift+P'], label: '跳到某一场，或找命令', run: () => set({ dialog: 'jump' }) },
  newScene: { keys: ['Ctrl+N'], label: '新场景', run: () => void newScene() },
  nextScene: { keys: ['Ctrl+PageDown'], label: '下一场', run: () => stepScene(1), repeats: true },
  prevScene: { keys: ['Ctrl+PageUp'], label: '上一场', run: () => stepScene(-1), repeats: true },
  play: { keys: ['F5'], label: '从光标所在的句子播放', run: () => void playFrom(get().at, get().cursor) },
  playTitle: { keys: ['Shift+F5'], label: '从标题画面开始玩', run: () => void playTitle() },
  import: { keys: ['Ctrl+I'], label: '导入稿子', run: () => set({ dialog: 'import' }) },
  export: { keys: ['Ctrl+E'], label: '导出', run: () => set({ dialog: 'export' }) },
  advanced: { keys: ['Ctrl+U'], label: '显示或收起源码', run: toggleAdvanced },
} satisfies Record<string, Command>
export type CommandId = keyof typeof list
export const COMMANDS: Record<CommandId, Command> = list

/** 只在“跳到”里能搜到的命令，没有快捷键。 */
export const MORE: { label: string; run: () => void }[] = [
  { label: '新章节', run: () => void newChapter() },
  { label: '体检', run: () => set({ dialog: 'check' }) },
  { label: '换成深色或浅色', run: toggleDark },
  { label: '在文件夹里显示这个作品', run: () => void reveal(get().dir) },
]

const PRETTY: Record<string, string> = { 'Ctrl+=': 'Ctrl +', 'Ctrl+-': 'Ctrl −', 'Ctrl+PageDown': 'Ctrl+PgDn', 'Ctrl+PageUp': 'Ctrl+PgUp' }
export const keyText = (k: string) => PRETTY[k] ?? k
export const hint = (id: CommandId) => keyText(COMMANDS[id].keys[0])
/** 按钮上的说明，后面带着快捷键。 */
export const tip = (id: CommandId, text = COMMANDS[id].label) => `${text}（${hint(id)}）`

/** 按键的写法，像 Ctrl+Shift+Z。开着中文输入法或大写锁定时也认得。 */
export function keyOf(e: KeyboardEvent): string {
  const code = /^(?:Key([A-Z])|(?:Digit|Numpad)(\d)|(Equal|NumpadAdd)|(Minus|NumpadSubtract))$/.exec(e.code)
  const byCode = code && (code[1] ?? code[2] ?? (code[3] ? '=' : '-'))
  const vague = e.key.length === 1 || ['Process', 'Unidentified', 'Dead'].includes(e.key)
  const key = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : (vague && byCode) || e.key
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', key].filter(Boolean).join('+')
}
const byKey = new Map(Object.values(COMMANDS).flatMap((c) => c.keys.map((k) => [k, c] as const)))

export const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.matches('input, textarea, select') || t.isContentEditable)
/** 有小面板或对话框开着，单个按键归它们管。 */
export const busy = () => !!document.querySelector('dialog[open], .popover')

export function onKey(e: KeyboardEvent) {
  if (e.isComposing) return
  // AltGr 打出来的是字，不是快捷键
  if (e.getModifierState('AltGraph')) return
  const k = keyOf(e)
  const page = /^Ctrl\+([1-6])$/.exec(k)
  const c: Command | undefined = page ? { keys: [], label: '', run: () => set({ page: NAV[Number(page[1]) - 1].page }) } : byKey.get(k)
  if (!c) return
  const t = e.target instanceof HTMLElement ? e.target : document.body
  const code = !!t.closest('.cm-editor')
  if (!get().dir && !c.anywhere) return
  if (!c.always && document.querySelector('dialog[open]')) {
    // 对话框里不放行，免得在它背后做事；浏览器自带的打字动作照旧
    if (!c.yields) e.preventDefault()
    return
  }
  if (c.yields === 'code' && code) return
  if (c.yields === 'input' && !code && t.matches('input, textarea')) return
  e.preventDefault()
  e.stopPropagation()
  if (e.repeat && !c.repeats) return
  if (c.always) return c.run()
  // 名字、标题这些框离开焦点才算填好：先让它交上来，做完再回到原处
  const field = t.matches('input, textarea') ? t : null
  field?.blur()
  c.run()
  if (field?.isConnected && document.activeElement === document.body) field.focus({ preventScroll: true })
}

let turned = 0
/** 按住 Ctrl 滚滚轮缩放界面。故事图上缩放的是图，由它自己处理。 */
export function onWheel(e: WheelEvent) {
  if (!e.ctrlKey || (e.target as Element).closest?.('.react-flow')) return
  e.preventDefault()
  // 触控板一次只来一点点，攒够一格再动
  if (Math.sign(turned) !== Math.sign(e.deltaY)) turned = 0
  turned += e.deltaMode ? e.deltaY * 40 : e.deltaY
  if (Math.abs(turned) < 50) return
  void zoom(turned < 0 ? 1 : -1)
  turned = 0
}

/** 快捷键一览里的其余部分：由各个页面自己处理的按键。 */
export const PAGE_KEYS: { group: string; keys: [string, string][] }[] = [
  {
    group: '写剧本',
    keys: [
      ['Tab', '选说话人'],
      ['/', '插入背景、角色、音乐、选项'],
      ['Shift+回车', '同一句里换行'],
      ['Ctrl+回车', '播放这一句'],
      ['Ctrl+D', '再来一份'],
      ['Alt+↑ / Alt+↓', '把这一行上移、下移'],
      ['Ctrl+Shift+K', '删掉这一行'],
      ['F2', '改这一场的标题'],
    ],
  },
  {
    group: '故事图',
    keys: [
      ['滚轮', '放大缩小这张图'],
      ['Shift+1', '看全整张图'],
      ['回车', '打开选中的一场'],
      ['F2', '改标题'],
      ['Ctrl+D', '再来一份'],
      ['Ctrl+A', '全部选中'],
      ['Delete', '删除'],
    ],
  },
]
