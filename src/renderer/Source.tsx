// “高级”：当前场景的源码，和语法手册。
import { autocompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { defaultKeymap, indentWithTab, selectAll, toggleComment } from '@codemirror/commands'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, drawSelection, EditorView, highlightActiveLine, keymap, lineNumbers, type DecorationSet } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getScene, sceneSource, setFileSource, setSceneSource, startsWithLabel } from '../core/edit.ts'
import { printKs, readTag } from '../core/ks.ts'
import { ENTRIES, findEntry, GROUPS, LISTED, paramRows, type Entry } from '../core/tags.ts'
import { clipMenu } from './Commands.tsx'
import { COMMANDS, hint } from './commands.ts'
import { entryIcon, Icon } from './icons.tsx'
import { active, insertEntry } from './script/insert.ts'
import { ctxNow, editDocs, playFrom, toast, useIssues, useStore } from './store.ts'
import { Button, Segments, showMenu } from './ui.tsx'

const ks = StreamLanguage.define<{ block: string; tag: boolean }>({
  startState: () => ({ block: '', tag: false }),
  token(s, st) {
    if (st.block) {
      if (s.sol() && s.match(new RegExp(`^\\t*[\\[@]\\s*end${st.block}\\]?`))) {
        st.block = ''
        return 'keyword'
      }
      if (s.match(/^\/\/.*/)) return 'comment'
      if (s.match(/^"(?:[^"\\]|\\.)*"|^'(?:[^'\\]|\\.)*'/)) return 'string'
      if (s.match(/^\d+/)) return 'number'
      if (s.match(/^(?:var|function|if|else|for|while|return|new|true|false|void|this|global|try|catch)\b/)) return 'keyword'
      s.next()
      return null
    }
    if (st.tag) {
      if (s.eatSpace()) return null
      if (s.eat(']')) {
        st.tag = false
        return 'bracket'
      }
      if (s.match(/^=\s*[&%]?(?:"(?:[^"`]|`.)*"|'(?:[^'`]|`.)*'|[^\s\]]*)/)) return 'string'
      if (s.match(/^[^\s=\]]+/)) return 'propertyName'
      s.next()
      return null
    }
    if (s.sol()) {
      if (s.match(/^\t*;.*/)) return 'comment'
      if (s.match(/^\t*\*.*/)) return 'heading'
      if (s.match(/^【[^】]*】/)) return 'labelName'
      const m = s.match(/^\t*@\s*\S+/) as RegExpMatchArray | null
      if (m) {
        st.tag = true
        return 'keyword'
      }
    }
    if (s.match('[[')) return null
    const m = s.match(/^\[\s*([^\s=\]]+)/) as RegExpMatchArray | null
    if (m) {
      if (m[1] === 'iscript') {
        st.block = 'script'
        s.skipToEnd()
      } else st.tag = true
      return 'keyword'
    }
    s.next()
    s.eatWhile(/[^[]/)
    return null
  },
  blankLine(st) {
    st.tag = false
  },
  languageData: { commentTokens: { line: ';' } },
})
const colors = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--c-tag)' },
  { tag: t.bracket, color: 'var(--ink-2)' },
  { tag: t.propertyName, color: 'var(--c-attr)' },
  { tag: t.string, color: 'var(--c-string)' },
  { tag: t.number, color: 'var(--c-number)' },
  { tag: t.comment, color: 'var(--c-comment)' },
  { tag: t.heading, color: 'var(--c-label)', fontWeight: '700' },
  { tag: t.labelName, color: 'var(--c-who)' },
])

const quoteIf = (v: string) => (/^[\w*.+\-@]+$/.test(v) ? v : `"${v}"`)
function complete(c: CompletionContext): CompletionResult | null {
  const ctx = ctxNow()
  const line = c.state.doc.lineAt(c.pos)
  const before = line.text.slice(0, c.pos - line.from)
  const who = /^【([^】/]*)$/.exec(before)
  if (who) return { from: c.pos - who[1].length, options: ctx.project.characters.map((x) => ({ label: x.name, apply: `${x.name}】`, type: 'variable' })) }
  const open = before.lastIndexOf('[')
  if (open < 0 || before.slice(open).includes(']') || before[open - 1] === '[') return null
  const inside = before.slice(open + 1)
  const head = /^\s*([^\s=\]]*)$/.exec(inside)
  if (head) {
    const list: Completion[] = [
      ...ctx.project.characters.map((x) => ({ label: x.name, detail: '角色', type: 'variable', boost: 3 })),
      ...ctx.project.backgrounds.map((x) => ({ label: x.name, detail: '背景', type: 'variable', boost: 2 })),
      ...ENTRIES.flatMap((e) => e.names.map((n) => ({ label: n, detail: e.title === n ? GROUPS[e.group] : e.title, info: e.summary, type: 'keyword' }))),
    ]
    return { from: c.pos - head[1].length, options: [...new Map(list.map((x) => [x.label, x])).values()] }
  }
  const tag = readTag(`[${inside.replace(/\s+\S*$/, '')}]`, 1, ']')?.tag
  if (!tag) return null
  const e = findEntry(tag, ctx)
  const val = /([^\s=]+)\s*=\s*"?([^"\s\]]*)$/.exec(inside)
  if (val) {
    const from = c.pos - val[2].length
    const quoted = before[from - line.from - 1] === '"'
    const make = (list: { value: string; label: string; hint?: string }[]) => ({ from, options: list.map((o) => ({ label: o.value, detail: o.label === o.value ? o.hint : o.label, apply: quoted ? `${o.value}"` : quoteIf(o.value), type: 'constant' })) })
    if (val[1] === 'target') return { from, options: ctx.scenes.filter((s) => s.file === ctx.file).map((s) => ({ label: s.id, detail: s.title, displayLabel: `${s.id} ${s.title}`, type: 'constant' })) }
    const p = e?.params.find((x) => x.kind === 'pick' && x.key === val[1])
    if (p?.kind === 'pick') return make(p.options(ctx, tag))
    if (['exp', 'cond', 'eval'].includes(val[1])) return { from, options: ctx.project.values.map((v) => ({ label: `f.${v.name}`, type: 'variable' })) }
    return null
  }
  const word = /[^\s=]*$/.exec(inside)![0]
  const opts: Completion[] = []
  for (const p of e?.params ?? []) {
    if (p.kind === 'bare') opts.push(...p.options(ctx, tag).map((o) => ({ label: o.value, detail: p.label, type: 'constant' })))
    else if ('key' in p) opts.push({ label: p.key, detail: p.label, apply: `${p.key}=`, type: 'property' })
  }
  return opts.length ? { from: c.pos - word.length, options: opts } : null
}

const mark = StateEffect.define<[number, number] | null>()
const marked = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    let out = set.map(tr.changes)
    for (const e of tr.effects)
      if (e.is(mark)) {
        const lines = []
        if (e.value) for (let n = e.value[0]; n <= Math.min(e.value[1], tr.state.doc.lines); n++) lines.push(Decoration.line({ class: 'cm-here' }).range(tr.state.doc.line(n).from))
        out = Decoration.set(lines)
      }
    return out
  },
  provide: (f) => EditorView.decorations.from(f),
})
const fromStore = Transaction.userEvent.of('store')
const count = (s: string) => (s.match(/\r\n|\r|\n/g) ?? []).length

function SourceView({ whole, about }: { whole: boolean; about: (entry: string) => void }) {
  const onAbout = useRef(about)
  onAbout.current = about
  const docs = useStore((s) => s.docs)
  const at = useStore((s) => s.at)
  const cursor = useStore((s) => s.cursor)
  const readonly = useStore((s) => s.readonly.includes(s.at.file))
  const issues = useIssues()
  const [torn, setTorn] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const lock = useRef(new Compartment())
  const scene = getScene(docs, at)
  const doc = docs.get(at.file)
  const text = (doc ? (whole ? printKs(doc) : scene ? sceneSource(scene, doc.eol) : '') : '').replace(/\r\n|\r/g, '\n')

  // 场景（或整个文件）每一段从第几行开始
  const spots = useMemo(() => {
    const out: { scene: string; block: number; from: number; to: number }[] = []
    if (!doc) return out
    let n = whole ? count(doc.preamble) + 1 : 1
    for (const s of whole ? doc.scenes : scene ? [scene] : []) {
      out.push({ scene: s.id, block: -1, from: n, to: n })
      n += count(s.labelRaw)
      s.blocks.forEach((b, i) => {
        n += count(b.lead)
        const size = Math.max(1, count(b.raw))
        out.push({ scene: s.id, block: i, from: n, to: n + size - 1 })
        n += count(b.raw)
      })
      n += count(s.tail)
    }
    return out
  }, [doc, scene, whole])

  const now = useRef({ whole, at, spots })
  now.current = { whole, at, spots }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text,
        extensions: [
          lineNumbers(), drawSelection(), highlightActiveLine(), highlightSelectionMatches(), search({ top: true }), lintGutter(), ks, syntaxHighlighting(colors), marked,
          EditorView.lineWrapping,
          autocompletion({ override: [complete] }),
          keymap.of([{ key: 'Mod-h', run: openSearchPanel, preventDefault: true }, ...searchKeymap, ...defaultKeymap, indentWithTab]),
          lock.current.of(EditorState.readOnly.of(readonly)),
          EditorState.phrases.of({ Find: '查找', Replace: '替换为', next: '下一个', previous: '上一个', all: '全选', 'match case': '区分大小写', regexp: '正则', 'by word': '整词', replace: '替换', 'replace all': '全部替换', close: '关闭' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((x) => x.isUserEvent('store'))) {
              const { whole: w, at: ref } = now.current
              const next = u.state.doc.toString()
              const whole2 = w || startsWithLabel(next)
              setTorn(!whole2)
              if (whole2) editDocs((d) => (w ? setFileSource(d, ref.file, next) : setSceneSource(d, ref, next)), `src:${ref.scene}`)
            }
            if (u.selectionSet || u.docChanged) {
              const tag = tagAt(u.state)
              const e = tag && findEntry(tag, ctxNow())
              if (!u.view.hasFocus) return
              if (e) useStore.setState({ entry: e.id })
              // 源码光标到哪一段，播放和高亮就跟到哪一段
              const n = u.state.doc.lineAt(u.state.selection.main.head).number
              const s = u.docChanged ? undefined : now.current.spots.findLast((x) => x.from <= n)
              if (s) queueMicrotask(() => useStore.setState((o) => ({ cursor: Math.max(0, s.block), ...(o.at.scene === s.scene ? {} : { at: { file: o.at.file, scene: s.scene } }) })))
            }
          }),
          EditorView.domEventHandlers({
            contextmenu: (e, v2) => {
              const pos = v2.posAtCoords({ x: e.clientX, y: e.clientY })
              const { main } = v2.state.selection
              if ((e.target as Element).closest('.cm-panels')) return false
              if (pos !== null && (main.empty || pos < main.from || pos > main.to)) v2.dispatch({ selection: { anchor: pos } })
              const focus = () => v2.focus()
              const locked = v2.state.readOnly
              const tag = tagAt(v2.state)
              const about = tag && findEntry(tag, ctxNow())
              showMenu(e, [
                ...clipMenu({ some: !v2.state.selection.main.empty, readonly: locked, focus, all: () => { focus(); selectAll(v2) } }),
                null,
                { label: '从这里播放', icon: 'play', hint: hint('play'), run: COMMANDS.play.run },
                ...(about ? [{ label: `“${about.title}”怎么用`, icon: 'book' as const, run: () => onAbout.current(about.id) }] : []),
                { label: '变成注释，或取消注释', icon: 'note', hint: 'Ctrl+/', disabled: locked, run: () => { focus(); toggleComment(v2) } },
                null,
                { label: '查找', icon: 'search', hint: hint('find'), run: () => void openSearchPanel(v2) },
                { label: '替换', icon: 'edit', hint: hint('replace'), disabled: locked, run: () => void openSearchPanel(v2) },
              ])
              return true
            },
            focus: (_, v2) => {
              active.insertSource = (s) => {
                const line = v2.state.doc.lineAt(v2.state.selection.main.head)
                const own = s.includes('\n') || /^\[[^\]]*\]$/.test(s.trim())
                if (own && line.text.trim()) v2.dispatch({ changes: { from: line.to, insert: `\n${s}` }, selection: { anchor: line.to + 1 + s.length }, scrollIntoView: true })
                else v2.dispatch({ ...v2.state.replaceSelection(s), scrollIntoView: true })
                v2.focus()
              }
              return false
            },
          }),
        ],
      }),
    })
    view.current = v
    return () => {
      active.insertSource = null
      v.destroy()
    }
  }, [])

  useEffect(() => {
    const v = view.current!
    const old = v.state.doc.toString()
    if (old === text) return
    let a = 0
    while (a < old.length && a < text.length && old[a] === text[a]) a++
    let b = 0
    while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++
    v.dispatch({ changes: { from: a, to: old.length - b, insert: text.slice(a, text.length - b) }, annotations: fromStore })
    setTorn(false)
  }, [text])
  useEffect(() => view.current!.dispatch({ effects: lock.current.reconfigure(EditorState.readOnly.of(readonly)) }), [readonly])

  useEffect(() => {
    const v = view.current!
    // 正在源码里打字：段落变了，重新对一次光标属于哪一段
    if (v.hasFocus) {
      const n = v.state.doc.lineAt(v.state.selection.main.head).number
      const mine = spots.findLast((x) => x.from <= n)
      if (mine && mine.scene === at.scene && Math.max(0, mine.block) !== cursor) return useStore.setState({ cursor: Math.max(0, mine.block) })
    }
    const s = spots.find((x) => x.scene === at.scene && x.block === cursor)
    const effects: StateEffect<unknown>[] = [mark.of(s ? [s.from, s.to] : null)]
    if (s && !v.hasFocus && s.from <= v.state.doc.lines) effects.push(EditorView.scrollIntoView(v.state.doc.line(s.from).from, { y: 'nearest', yMargin: 60 }))
    v.dispatch({ effects })
  }, [cursor, spots, at.scene])

  useEffect(() => {
    const v = view.current!
    const list = issues.flatMap((i): Diagnostic[] => {
      if (i.level === 'todo' || i.scene?.file !== at.file) return []
      const s = spots.find((x) => x.scene === i.scene!.scene && x.block === (i.block ?? -1))
      if (!s || s.to > v.state.doc.lines) return []
      return [{ from: v.state.doc.line(s.from).from, to: v.state.doc.line(s.to).to, severity: i.level === 'error' ? 'error' : 'warning', message: i.text }]
    })
    v.dispatch(setDiagnostics(v.state, list.sort((x, y) => x.from - y.from)))
  }, [issues, spots, at.file, text])

  return (
    <>
      {torn && <p className="notice">第一行要写成“*编号|标题”，这一场才留得住。写好之前，这里的改动先不算数。</p>}
      <div className="source" ref={host} />
    </>
  )
}

function tagAt(state: EditorState) {
  const pos = state.selection.main.head
  const line = state.doc.lineAt(pos)
  const col = pos - line.from
  if (line.text.trimStart().startsWith('@')) return readTag(line.text.trimStart(), 1, null)?.tag
  for (const m of line.text.matchAll(/\[[^\]]*\]?/g)) if (m.index <= col && col <= m.index + m[0].length) return readTag(m[0].endsWith(']') ? m[0] : `${m[0]}]`, 1, ']')?.tag
  return undefined
}

const copyExample = (e: Entry) => void navigator.clipboard.writeText(e.example).then(() => toast('示例已复制'))
function Handbook() {
  const entry = useStore((s) => s.entry)
  const [q, setQ] = useState('')
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!entry) return
    setQ('')
    const h = setTimeout(() => list.current?.querySelector(`[data-id="${entry}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 30)
    return () => clearTimeout(h)
  }, [entry])
  const hit = (e: Entry) => !q || [e.title, e.summary, ...e.names, e.example].some((x) => x.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="handbook">
      <label className="search">
        <Icon name="search" size={15} />
        <input value={q} placeholder="找指令或效果" onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="handbook-list" ref={list}>
        {Object.entries(GROUPS).map(([g, label]) => {
          const es = LISTED.filter((e) => e.group === g && hit(e))
          return es.length ? (
            <section key={g}>
              <h3>{label}</h3>
              {es.map((e) => (
                <article
                  key={e.id}
                  data-id={e.id}
                  className={entry === e.id ? 'on' : ''}
                  onContextMenu={(ev) => getSelection()?.isCollapsed && showMenu(ev, [
                    { label: '插入到光标处', icon: 'plus', run: () => void insertEntry(e) },
                    { label: '复制示例', icon: 'copy', run: () => copyExample(e) },
                  ])}
                >
                  <header>
                    <Icon name={entryIcon(e.id, e.group)} size={15} />
                    <h4>{e.title}</h4>
                    <Button small tone="quiet" icon="plus" title="插入到光标处" onClick={() => void insertEntry(e)}>
                      插入
                    </Button>
                  </header>
                  <p>{e.summary}</p>
                  {e.detail && <p className="muted">{e.detail}</p>}
                  <pre onDoubleClick={() => copyExample(e)}>{e.example}</pre>
                  {paramRows(e).length > 0 && (
                    <dl>
                      {paramRows(e).map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </article>
              ))}
            </section>
          ) : null
        })}
      </div>
    </div>
  )
}

export function Advanced() {
  const [whole, setWhole] = useState(false)
  const [split, setSplit] = useState(true)
  return (
    <aside className="advanced">
      <header>
        <Segments value={whole ? 1 : 0} options={[{ value: 0, label: '本场景' }, { value: 1, label: '整章源码' }]} onChange={(v) => setWhole(!!v)} />
        <Button small tone="quiet" icon="play" title="从光标所在的句子播放" onClick={() => void playFrom(useStore.getState().at, useStore.getState().cursor)} />
        <Button small tone="quiet" icon="book" active={split} onClick={() => setSplit(!split)}>
          语法手册
        </Button>
      </header>
      <SourceView key={String(whole)} whole={whole} about={(entry) => { setSplit(true); useStore.setState({ entry: '' }); setTimeout(() => useStore.setState({ entry })) }} />
      {split && <Handbook />}
    </aside>
  )
}
