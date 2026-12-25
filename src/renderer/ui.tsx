import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { Icon, type IconName } from './icons.tsx'

type Click = () => void
export function Button({ icon, children, onClick, tone = 'plain', small, disabled, title, active }: { icon?: IconName; children?: ReactNode; onClick?: Click; tone?: 'plain' | 'main' | 'quiet' | 'bad'; small?: boolean; disabled?: boolean; title?: string; active?: boolean }) {
  return (
    <button type="button" className={`btn ${tone}${small ? ' small' : ''}${children ? '' : ' only'}${active ? ' active' : ''}`} onClick={onClick} disabled={disabled} title={title} aria-label={children ? undefined : title} aria-pressed={active}>
      {icon && <Icon name={icon} size={small ? 15 : 17} />}
      {children}
    </button>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

/** 失去焦点或回车才提交的输入框；提交被拒时显示原因并保留输入。 */
export function CommitInput({ value, onCommit, problem, placeholder, className, autoFocus, readOnly }: { value: string; onCommit: (v: string) => void; problem?: (v: string) => string; placeholder?: string; className?: string; autoFocus?: boolean; readOnly?: boolean }) {
  const [text, setText] = useState(value)
  const [why, setWhy] = useState('')
  useEffect(() => {
    setText(value)
    setWhy('')
  }, [value])
  const commit = () => {
    const v = text.trim()
    if (v === value) return setWhy('')
    const p = problem?.(v) ?? ''
    setWhy(p)
    if (!p) onCommit(v)
  }
  return (
    <span className="commit">
      <input
        className={className}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-invalid={!!why}
        readOnly={readOnly}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(value)
            setWhy('')
          }
        }}
      />
      {why && <span className="field-bad">{why}</span>}
    </span>
  )
}

export function Segments<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode; hint?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="segments" role="radiogroup">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} title={o.hint} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 开着的小面板，后开的在后面。按 Esc 只关最上面的一层。 */
const layers: object[] = []
/** 从屏幕上某个位置弹出的小面板，点外面或按 Esc 关闭，不会伸出窗口。onClose 收到按键事件，说明是按 Esc 关的。 */
export function Popover({ at, onClose, children, className = '', focus = true }: { at: { x: number; y: number; flip?: number }; onClose: (esc?: KeyboardEvent) => void; children: ReactNode; className?: string; focus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // 对话框开着时它盖住一切，小面板要放进它里面才点得到
  const [host] = useState(() => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body)
  const [pos, setPos] = useState<CSSProperties>({ left: at.x, top: at.y, opacity: 0 }) // 用透明而不是隐藏，隐藏的元素拿不到焦点
  useLayoutEffect(() => {
    const el = ref.current!
    const place = () => {
      const { offsetWidth: w, offsetHeight: h } = el
      const x = Math.max(8, Math.min(at.x, innerWidth - w - 8))
      const below = at.y + h + 8 <= innerHeight
      const up = (at.flip ?? at.y) - h
      setPos({ left: x, top: below ? at.y : Math.max(8, up >= 8 ? up : innerHeight - h - 8) })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    addEventListener('resize', place)
    return () => {
      ro.disconnect()
      removeEventListener('resize', place)
    }
  }, [at.x, at.y, at.flip])
  useEffect(() => {
    if (focus) ref.current?.querySelector<HTMLElement>('input,button,select,[tabindex]')?.focus({ preventScroll: true })
    const down = (e: globalThis.MouseEvent) => {
      const t = e.target as HTMLElement
      if (!ref.current?.contains(t) && !t.closest('.popover')) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || layers.at(-1) !== ref) return
      e.preventDefault()
      e.stopImmediatePropagation()
      onClose(e)
    }
    layers.push(ref)
    addEventListener('mousedown', down, true)
    addEventListener('keydown', key, true)
    return () => {
      layers.splice(layers.indexOf(ref), 1)
      removeEventListener('mousedown', down, true)
      removeEventListener('keydown', key, true)
    }
  }, [])
  return createPortal(
    <div ref={ref} className={`popover ${className}`} style={pos}>
      {children}
    </div>,
    host,
  )
}

export interface MenuItem {
  label: string
  icon?: IconName
  hint?: string
  bad?: boolean
  disabled?: boolean
  run: Click
}
/** 菜单不抢焦点：文字选区和正在填的输入框都留在原处。上下键挑选，回车执行。 */
export function Menu({ at, items, onClose }: { at: { x: number; y: number }; items: (MenuItem | null)[]; onClose: Click }) {
  const [on, setOn] = useState(-1)
  const pick = (i: MenuItem) => {
    onClose()
    i.run()
  }
  const live = useRef({ on, items, pick, onClose })
  live.current = { on, items, pick, onClose }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (['Escape', 'Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
      const { on: now, items: list } = live.current
      const able = list.flatMap((x, n) => (x && !x.disabled ? [n] : []))
      const i = able.indexOf(now)
      if (e.key === 'ArrowDown') setOn(able[(i + 1) % able.length])
      else if (e.key === 'ArrowUp') setOn(able.at(i < 0 ? -1 : i - 1)!)
      else if (e.key === 'Home') setOn(able[0])
      else if (e.key === 'End') setOn(able.at(-1)!)
      else if (e.key === 'Enter' || e.key === ' ') {
        if (i >= 0 && !e.repeat) live.current.pick(list[now]!)
      } else {
        // 别的键收起菜单，照常起作用
        return live.current.onClose()
      }
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [])
  return (
    <Popover at={at} onClose={onClose} className="menu" focus={false}>
      {items.map((i, n) =>
        i ? (
          <button
            key={i.label}
            type="button"
            tabIndex={-1}
            className={`${i.bad ? 'bad' : ''}${on === n ? ' on' : ''}`}
            disabled={i.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => on !== n && setOn(n)}
            onClick={() => pick(i)}
          >
            {i.icon && <Icon name={i.icon} size={16} />}
            <span>{i.label}</span>
            {i.hint && <kbd>{i.hint}</kbd>}
          </button>
        ) : (
          <hr key={n} />
        ),
      )}
    </Popover>
  )
}

const useMenu = create<{ at: { x: number; y: number } | null; items: (MenuItem | null)[]; n: number }>(() => ({ at: null, items: [], n: 0 }))
/** 在鼠标的位置弹出右键菜单。 */
export function showMenu(e: { clientX: number; clientY: number; preventDefault: () => void }, items: (MenuItem | null)[]) {
  e.preventDefault()
  useMenu.setState((s) => ({ at: { x: e.clientX, y: e.clientY }, items, n: s.n + 1 }))
}
export function MenuHost() {
  const { at, items, n } = useMenu()
  return at && <Menu key={n} at={at} items={items} onClose={() => useMenu.setState({ at: null })} />
}

/** 列表里的一项：右键弹菜单；焦点在它上面时，菜单里标着 F2 和 Delete 的事也能直接按键做。 */
export const itemMenu = (items: (el: HTMLElement) => (MenuItem | null)[]) => ({
  onContextMenu: (e: MouseEvent<HTMLElement>) => {
    if (!(e.target as HTMLElement).closest('input, select') && !e.defaultPrevented) showMenu(e, items(e.currentTarget))
  },
  onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!['F2', 'Delete'].includes(e.key) || e.defaultPrevented || (e.target as HTMLElement).closest('input, select')) return
    const hit = items(e.currentTarget).find((i) => i?.hint === e.key)
    if (!hit || hit.disabled) return
    e.preventDefault()
    hit.run()
  },
})
/** 把焦点放进这一项的名字框，全选好等着改。 */
export const editName = (el: Element | null) => el?.querySelector<HTMLInputElement>('.commit input')?.select()

/** keep：里面有没提交的内容，点外面不关。不给 onClose：一定要选一个按钮，哪个都不预先选中，免得随手一按就选了。 */
export function Dialog({ title, onClose, children, footer, wide, keep }: { title: string; onClose?: Click; children: ReactNode; footer?: ReactNode; wide?: boolean; keep?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    const before = document.activeElement as HTMLElement | null
    el.showModal()
    // 默认会落在右上角的关闭按钮上，改成先给输入框，没有就给主按钮；主按钮是危险操作时给“取消”
    const first = el.querySelector<HTMLElement>('.dialog-body :is(input, textarea, select), footer:has(.btn.bad) .btn:first-child, footer:not(:has(.btn.bad)) .btn:last-child')
    if (onClose) first?.focus()
    else el.focus()
    if (first instanceof HTMLInputElement) first.select()
    return () => {
      if (document.activeElement === document.body || el.contains(document.activeElement)) before?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      className={`dialog${wide ? ' wide' : ''}`}
      onCancel={(e) => {
        e.preventDefault()
        onClose?.()
      }}
      onMouseDown={(e) => !keep && e.target === ref.current && onClose?.()}
    >
      <div className="dialog-in">
        <header>
          <h2>{title}</h2>
          {onClose && <Button icon="close" tone="quiet" title="关闭" onClick={onClose} />}
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={30} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

/** 把文件拖到这里。 */
export function DropZone({ onFiles, children, className = '', onClick, title, menu }: { onFiles: (paths: string[]) => void; children: ReactNode; className?: string; onClick?: Click; title?: string; menu?: ReturnType<typeof itemMenu> }) {
  const [over, setOver] = useState(0)
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      {...(onClick ? { type: 'button' as const } : {})}
      {...menu}
      className={`drop ${className}${over ? ' over' : ''}`}
      title={title}
      onClick={onClick}
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes('Files')) setOver((n) => n + 1)
      }}
      onDragLeave={() => setOver((n) => Math.max(0, n - 1))}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(e) => {
        setOver(0)
        const list = [...e.dataTransfer.files].map((f) => window.krc.pathOf(f)).filter(Boolean)
        if (!list.length) return
        e.preventDefault()
        e.stopPropagation()
        onFiles(list)
      }}
    >
      {children}
    </Tag>
  )
}

export const img = (rel: string, w: number, stamp: number, crop = '') => `krc://img/${rel.split('/').map(encodeURIComponent).join('/')}?w=${w}&v=${stamp}${crop ? `&crop=${crop}` : ''}`
