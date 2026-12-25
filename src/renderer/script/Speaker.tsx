// 选这一句由谁来说，以及“这个名字还不是角色”的提示。
import { useMemo, useState } from 'react'
import { useStore } from '../store.ts'
import { Icon } from '../icons.tsx'
import { Popover } from '../ui.tsx'
import { nameProblem } from '../../core/names.ts'
import { takenNames } from '../../core/project.ts'
import { createCharacter, newCharacter } from './insert.ts'

export interface SpeakerTarget {
  pos: number
  speaker: string | null
  display: string | null
  at: { x: number; y: number; flip: number }
  /** 最近说过话的人，最可能接话的排前面。 */
  recent: string[]
}

export interface Stranger {
  pos: number
  name: string
  /** 已经是角色，只是这一句还没交给这个人。 */
  known: boolean
  at: { x: number; y: number; flip: number }
}

/** 行首写了“老师：”，但还没有这个角色。不抢焦点，不理会就照常当旁白。 */
export function StrangerHint({ target, onPick, onClose, onRefuse }: { target: Stranger; onPick: () => void; onClose: () => void; onRefuse: () => void }) {
  return (
    <Popover at={target.at} onClose={(esc) => (esc ? onRefuse() : onClose())} className="stranger" focus={false}>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onPick}>
        <Icon name="role" size={15} />
        {target.known ? `让${target.name}说这句` : `新建角色“${target.name}”，这句由${target.name}来说`}
        <kbd>Tab</kbd>
      </button>
      <button type="button" className="no" onMouseDown={(e) => e.preventDefault()} onClick={onRefuse}>
        不是人名
      </button>
    </Popover>
  )
}

export function SpeakerMenu({ target, onPick, onClose }: { target: SpeakerTarget; onPick: (speaker: string | null, display: string | null) => void; onClose: () => void }) {
  const project = useStore((s) => s.project)
  const { characters } = project
  const taken = useMemo(() => takenNames(project), [project])
  const [query, setQuery] = useState('')
  const [display, setDisplay] = useState(target.display ?? '')
  const [cursor, setCursor] = useState(0)
  const items = useMemo(() => {
    const names = [...new Set([...target.recent, ...characters.map((c) => c.name)])]
    const hit = names.filter((n) => n.includes(query))
    const list: { label: string; value: string | null | undefined; color?: string; make?: boolean }[] = hit.map((n) => ({ label: n, value: n, color: characters.find((c) => c.name === n)?.color }))
    if (!query || '旁白'.includes(query)) list.push({ label: '旁白（没有名字）', value: null })
    if (query && !names.includes(query)) {
      if (!nameProblem(query, taken)) list.push({ label: `新建角色“${query}”`, value: query, make: true })
      if (!/[【】/\s]/.test(query)) list.push({ label: `只当名字用，没有立绘`, value: query })
    } else list.push({ label: '＋ 新角色…', value: undefined })
    return list
  }, [characters, query, target.recent, taken])
  const choose = async (v: string | null | undefined, make?: boolean) => {
    if (v === undefined) {
      onClose()
      await newCharacter((name) => onPick(name, null))
      return
    }
    onPick(v, v !== null && v === target.speaker ? display.trim() || null : null)
    if (make) await createCharacter(v!)
  }
  return (
    <Popover at={target.at} onClose={onClose} className="speaker-menu">
      <input
        value={query}
        placeholder="谁在说话？"
        onChange={(e) => {
          setQuery(e.target.value.trim())
          setCursor(0)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setCursor((c) => (c + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length)
          } else if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault()
            void choose(items[cursor]?.value, items[cursor]?.make)
          }
        }}
      />
      <div className="menu-list">
        {items.map((i, n) => (
          <button key={i.label} type="button" className={n === cursor ? 'on' : ''} onMouseMove={() => setCursor(n)} onClick={() => void choose(i.value, i.make)}>
            <span className="dot" style={{ background: i.color ?? 'transparent' }} />
            {i.label}
            {i.value === target.speaker && <em>现在</em>}
          </button>
        ))}
      </div>
      {target.speaker !== null && (
        <label className="alias">
          <span>对玩家显示成</span>
          <input
            value={display}
            placeholder={target.speaker}
            onChange={(e) => setDisplay(e.target.value.replace(/[【】/]/g, ''))}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              // 焦点马上回到剧本，不拦住的话这一下回车会在剧本里多分一行
              e.preventDefault()
              onPick(target.speaker, display.trim() || null)
            }}
            onBlur={() => (display.trim() || null) !== target.display && onPick(target.speaker, display.trim() || null)}
          />
        </label>
      )}
    </Popover>
  )
}
