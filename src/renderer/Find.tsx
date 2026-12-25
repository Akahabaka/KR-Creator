// 查找栏：在整部作品的台词和选项里找，也能替换。
import { useEffect, useMemo, useRef } from 'react'
import { findAll, hitAfter, replaceHits, sameHit, type Hit } from '../core/find.ts'
import { finder, keyOf, tip } from './commands.ts'
import { active } from './script/insert.ts'
import { editDocs, goTo, toast, toastUndo, undo, useStore } from './store.ts'
import { Button } from './ui.tsx'

const get = useStore.getState
const setFind = (patch: Partial<NonNullable<ReturnType<typeof get>['find']>>) => useStore.setState((s) => (s.find ? { find: { ...s.find, ...patch } } : {}))
/** “替换为”里填的字，关掉再打开还在。 */
let lastWith = ''

export function FindBar() {
  const find = useStore((s) => s.find)!
  const docs = useStore((s) => s.docs)
  const project = useStore((s) => s.project)
  const readonly = useStore((s) => s.readonly)
  const input = useRef<HTMLInputElement>(null)
  const withRef = useRef<HTMLInputElement>(null)
  /** 刚在这里替换了几次。这时按 Ctrl+Z 是要撤销替换，不是改框里的字。 */
  const swaps = useRef(0)
  /** 逐个替换到了底，下一次从头开始。 */
  const ended = useRef(false)
  const hits = useMemo(() => findAll(docs, project, find.q), [docs, project, find.q])
  const now = hits.findIndex((h) => sameHit(h, find.hit))

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [find.n])

  const show = (hit: Hit | null) => {
    setFind({ hit })
    if (hit) goTo({ file: hit.file, scene: hit.scene }, hit.block, 'script', true)
  }
  const step = (by: 1 | -1) => {
    if (!hits.length) return
    if (ended.current && by > 0) {
      ended.current = false
      return show(hits[0])
    }
    if (now >= 0) return show(hits[(now + by + hits.length) % hits.length])
    const { at: here, cursor } = get()
    const next = hitAfter(docs, project, hits, find.hit ?? { ...here, block: cursor })
    show(by > 0 ? next : hits[(hits.indexOf(next!) - 1 + hits.length) % hits.length])
  }
  finder.step = step
  useEffect(() => () => void (finder.step = null), [])

  // 边打边找，但不离开眼前这一场；要去别的场景，由回车来决定
  const type = (q: string) => {
    swaps.current = 0
    ended.current = false
    const { at: here, cursor, page } = get()
    const mine = page === 'script' ? findAll(docs, project, q).filter((h) => h.file === here.file && h.scene === here.scene) : []
    const hit = hitAfter(docs, project, mine, find.hit ?? { ...here, block: cursor })
    setFind({ q, hit })
    if (hit) goTo(here, hit.block, 'script', true)
  }

  const close = () => {
    useStore.setState({ find: null })
    if (get().page === 'script') active.editor?.view.focus()
  }
  const can = (h: Hit) => !readonly.includes(h.file)
  const swapOne = () => {
    const hit = hits[now]
    if (!hit) return step(1)
    if (!can(hit)) return toast('这个文件只能查看，没有替换')
    const to = withRef.current!.value
    editDocs((d) => replaceHits(d, [hit], to))
    swaps.current++
    const { docs: after } = get()
    // 接着去下一处；整句删空时这一段没了，就从这个位置往后找
    const next = hitAfter(after, project, findAll(after, project, find.q), { ...hit, from: hit.from + to.length }, false)
    // 到底了先停一停：自动绕回去的话，会把刚换好的又换一遍
    ended.current = !next
    if (!next) toast('后面没有了，再按就从头找', 'info', undefined, { tag: 'find' })
    show(next)
  }
  const swapAll = () => {
    const list = hits.filter(can)
    if (!list.length) return
    const to = withRef.current!.value
    editDocs((d) => replaceHits(d, list, to))
    swaps.current++
    setFind({ hit: null })
    toastUndo(`替换了 ${list.length} 处${list.length < hits.length ? '，只能查看的文件没有动' : ''}`)
  }

  const scenes = new Set(hits.map((h) => h.file + h.scene)).size
  const count = !find.q ? '' : !hits.length ? '没有找到' : now >= 0 ? `${now + 1} / ${hits.length}` : `${hits.length} 处${scenes > 1 ? `，${scenes} 场` : ''}`
  return (
    <div
      className="find-bar"
      role="search"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') close()
        else if (keyOf(e.nativeEvent) === 'Ctrl+Z' && swaps.current) {
          swaps.current--
          undo()
        } else return
        e.preventDefault()
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) swaps.current = 0
      }}
    >
      <Button small tone="quiet" icon={find.swap ? 'down' : 'right'} title={find.swap ? '收起替换' : tip('replace')} onClick={() => setFind({ swap: !find.swap })} />
      <div>
        <span>
          <input
            ref={input}
            value={find.q}
            placeholder="在台词和选项里找"
            aria-label="查找"
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              step(e.shiftKey ? -1 : 1)
            }}
          />
          <em className={find.q && !hits.length ? 'none' : ''}>{count}</em>
          <Button small tone="quiet" icon="up" title={tip('findPrev')} disabled={!hits.length} onClick={() => step(-1)} />
          <Button small tone="quiet" icon="lower" title={tip('findNext')} disabled={!hits.length} onClick={() => step(1)} />
          <Button small tone="quiet" icon="close" title="关闭（Esc）" onClick={close} />
        </span>
        {find.swap && (
          <span>
            <input
              ref={withRef}
              defaultValue={lastWith}
              placeholder="替换为"
              aria-label="替换为"
              onChange={(e) => {
                lastWith = e.target.value
                swaps.current = 0
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                if (!e.repeat) swapOne()
              }}
            />
            <Button small disabled={!hits.length} onClick={swapOne}>替换</Button>
            <Button small disabled={!hits.length} onClick={swapAll}>全部替换</Button>
          </span>
        )}
      </div>
    </div>
  )
}
