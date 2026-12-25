// 快捷键一览、“跳到”面板，以及输入框的右键菜单。
import { useMemo, useRef, useState } from 'react'
import type { Edit } from '../core/api.ts'
import { sceneInfos } from '../core/edit.ts'
import { COMMANDS, hint, keyText, MORE, NAV, PAGE_KEYS, type CommandId } from './commands.ts'
import { Icon, type IconName } from './icons.tsx'
import { call, goTo, useStore } from './store.ts'
import { Dialog, Popover, showMenu, type MenuItem } from './ui.tsx'

// ------------------------------------------------------------------ 快捷键一览

const GROUPS: { group: string; ids: CommandId[]; more?: [string, string][] }[] = [
  { group: '通用', ids: ['save', 'undo', 'redo', 'newScene', 'open', 'close', 'import', 'export', 'advanced', 'keys'] },
  { group: '找东西', ids: ['find', 'replace', 'findNext', 'findPrev', 'jump', 'nextScene', 'prevScene'], more: [['Ctrl+1 到 Ctrl+6', '切换左边的六个页面']] },
  { group: '播放', ids: ['play', 'playTitle'] },
  { group: '界面大小', ids: ['zoomIn', 'zoomOut', 'zoomReset', 'fullScreen'], more: [['Ctrl+滚轮', '放大缩小界面']] },
]

const Keys = ({ rows }: { rows: [string, string][] }) => (
  <dl>
    {rows.map(([k, v]) => (
      <div key={k + v}>
        <dt><kbd>{k}</kbd></dt>
        <dd>{v}</dd>
      </div>
    ))}
  </dl>
)
export function KeysDialog() {
  return (
    <Dialog title="快捷键" wide onClose={() => useStore.setState({ dialog: null })}>
      <p className="muted">记不住也没关系：场景、台词、角色、素材和文字上点右键，能做的事都在菜单里。</p>
      <div className="keys-list">
        {GROUPS.map((g) => (
          <section key={g.group}>
            <h3>{g.group}</h3>
            <Keys rows={[...g.ids.map((id): [string, string] => [hint(id), COMMANDS[id].label]), ...(g.more ?? [])]} />
          </section>
        ))}
        {PAGE_KEYS.map((g) => (
          <section key={g.group}>
            <h3>{g.group}</h3>
            <Keys rows={g.keys} />
          </section>
        ))}
      </div>
    </Dialog>
  )
}

// ------------------------------------------------------------------ 跳到某一场，或找命令

interface Row {
  key: string
  icon: IconName
  label: string
  note: string
  run: () => void
}
export function Palette() {
  const docs = useStore((s) => s.docs)
  const project = useStore((s) => s.project)
  const [q, setQ] = useState('')
  const [on, setOn] = useState(0)
  const before = useRef(document.activeElement as HTMLElement | null)
  const list = useRef<HTMLDivElement>(null)
  const rows = useMemo((): Row[] => {
    const has = (...s: string[]) => s.some((x) => x.toLowerCase().includes(q.trim().toLowerCase()))
    const scenes = sceneInfos(docs, project).filter((s) => has(s.title, s.chapter)).map((s): Row => ({ key: s.file + s.id, icon: 'script', label: s.title, note: s.chapter, run: () => goTo({ file: s.file, scene: s.id }) }))
    if (!q.trim()) return scenes
    const pages = NAV.filter((n) => has(n.label)).map((n): Row => ({ key: n.page, icon: n.icon, label: n.label, note: `Ctrl+${NAV.indexOf(n) + 1}`, run: () => useStore.setState({ page: n.page }) }))
    const commands = Object.entries(COMMANDS).filter(([id, c]) => id !== 'jump' && has(c.label)).map(([id, c]): Row => ({ key: id, icon: 'keys', label: c.label, note: keyText(c.keys[0]), run: c.run }))
    const more = MORE.filter((c) => has(c.label)).map((c): Row => ({ key: c.label, icon: 'keys', label: c.label, note: '', run: c.run }))
    return [...scenes, ...pages, ...commands, ...more]
  }, [docs, project, q])
  const close = (back = true) => {
    useStore.setState({ dialog: null })
    if (back) before.current?.focus({ preventScroll: true })
  }
  const pick = (r?: Row) => {
    if (!r) return
    close()
    r.run()
  }
  const move = (by: number) => {
    const n = (on + by + rows.length) % rows.length
    setOn(n)
    list.current?.children[n]?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <Popover at={{ x: Math.max(8, innerWidth / 2 - 270), y: 58 }} className="palette" onClose={(esc) => close(!!esc)}>
      <label className="search">
        <Icon name="search" size={15} />
        <input
          value={q}
          placeholder="场景的标题，或想做的事"
          onChange={(e) => {
            setQ(e.target.value)
            setOn(0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return
            e.preventDefault()
            if (e.key === 'Enter') pick(rows[on])
            else if (rows.length) move(e.key === 'ArrowDown' ? 1 : -1)
          }}
        />
      </label>
      <div className="menu-list" ref={list}>
        {rows.map((r, i) => (
          <button key={r.key} type="button" tabIndex={-1} className={i === on ? 'on' : ''} onMouseMove={() => on !== i && setOn(i)} onClick={() => pick(r)}>
            <Icon name={r.icon} size={16} />
            {r.label}
            <em>{r.note}</em>
          </button>
        ))}
        {!rows.length && <p className="muted">没有这样的场景或命令</p>}
      </div>
    </Popover>
  )
}

// ------------------------------------------------------------------ 文字的右键菜单

/** 剪切、复制、粘贴、全选。focus 把焦点放回原来的地方，动作才会落在对的位置；all 是编辑器自己的全选。 */
export const clipMenu = (o: { some: boolean; readonly: boolean; focus: () => void; all?: () => void }): (MenuItem | null)[] => {
  const act = (what: Edit) => () => {
    o.focus()
    void call('edit', what)
  }
  return [
    { label: '剪切', icon: 'cut', hint: 'Ctrl+X', disabled: !o.some || o.readonly, run: act('cut') },
    { label: '复制', icon: 'copy', hint: 'Ctrl+C', disabled: !o.some, run: act('copy') },
    { label: '粘贴', icon: 'paste', hint: 'Ctrl+V', disabled: o.readonly, run: act('paste') },
    { label: '全选', hint: 'Ctrl+A', icon: 'text', run: o.all ?? act('selectAll') },
  ]
}

export function textMenu(e: MouseEvent) {
  if (e.defaultPrevented || !(e.target instanceof Element) || e.target.closest('.menu')) return
  const el = e.target.closest<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  if (el && !['color', 'range', 'checkbox', 'radio'].includes(el.type)) {
    if (el.disabled) return
    // 数字框不告诉我们选了哪几个字，就当作有选中的
    const some = el.selectionStart === null || el.selectionStart !== el.selectionEnd
    const focus = () => el.focus({ preventScroll: true })
    focus()
    return showMenu(e, [{ label: '撤销', icon: 'undo', hint: 'Ctrl+Z', disabled: el.readOnly, run: () => { focus(); void call('edit', 'undo') } }, null, ...clipMenu({ some, readonly: el.readOnly, focus })])
  }
  const picked = getSelection()
  if (picked && !picked.isCollapsed && picked.containsNode(e.target, true)) showMenu(e, [{ label: '复制', icon: 'copy', hint: 'Ctrl+C', run: () => void call('edit', 'copy') }])
}
