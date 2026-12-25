import { Extension } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { Dropcursor, Gapcursor } from '@tiptap/extensions'
import { NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import { Fragment } from '@tiptap/pm/model'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getScene, joinPoint, mapScene, retitleScene, sceneEnd, setNext, splitScene, type Docs } from '../../core/edit.ts'
import { buildEdges, type SceneRef } from '../../core/graph.ts'
import { attr, formatTag, makeTags, partsText, readTag, withAttr, type Block, type Tag } from '../../core/ks.ts'
import { speakerIn } from '../../core/import-text.ts'
import { nameProblem } from '../../core/names.ts'
import { SHIORI, takenNames } from '../../core/project.ts'
import { frameOf, setBody, stageAt } from '../../core/stage.ts'
import { clipMenu } from '../Commands.tsx'
import { busy, keyOf } from '../commands.ts'
import { promptBox } from '../dialogs.tsx'
import { Icon } from '../icons.tsx'
import { breakUndo, change, ctxNow, editDocs, editProject, goTo, playFrom, stopPreview, toast, useCtx, useIssues, useStore } from '../store.ts'
import { Button, CommitInput, Menu, Popover, showMenu, type MenuItem } from '../ui.tsx'
import { emptyLine, fromDoc, toDoc } from './convert.ts'
import { active, createCharacter, entryById, insertBranch, besideCard, insertEntry, insertSource, isEnd } from './insert.ts'
import { Looks, looksKey, outside, STYLED } from './looks.ts'
import { Card, Choice, Code, Fx, Line, Note } from './nodes.tsx'
import { sliceOfText, textOfSlice } from './paste.ts'
import { slashItems, SlashMenu, type SlashItem } from './Slash.tsx'
import { StagePane } from './StagePane.tsx'
import { SpeakerMenu, StrangerHint, type SpeakerTarget, type Stranger } from './Speaker.tsx'
import { ScenePick, TagForm } from './TagForm.tsx'

export function ScriptPage() {
  const at = useStore((s) => s.at)
  const has = useStore((s) => !!getScene(s.docs, s.at))
  if (!has) return <main className="page" />
  return <SceneEditor key={at.file + at.scene} at={at} />
}

const Keys = Extension.create<{ run: { current: Record<string, (e: Editor) => boolean> } }>({
  name: 'keys',
  priority: 1000,
  addOptions: () => ({ run: { current: {} } }),
  addKeyboardShortcuts() {
    return Object.fromEntries(['Enter', 'Shift-Enter', 'Mod-Enter', 'Backspace', 'Tab', 'Mod-a', 'Mod-d', 'Alt-ArrowUp', 'Alt-ArrowDown', 'Mod-Shift-k'].map((k) => [k, () => this.options.run.current[k]?.(this.editor as Editor) ?? false]))
  },
})

interface Slash {
  from: number
  to: number
  inline: boolean
  at: { x: number; y: number; flip: number }
}
interface Row {
  i: number
  pos: number
  top: number
  height: number
}

function SceneEditor({ at }: { at: SceneRef }) {
  const ctx = useCtx()
  const scene = useStore((s) => getScene(s.docs, at))!
  const eol = useStore((s) => s.docs.get(at.file)!.eol)
  const first = useStore((s) => s.docs.get(at.file)!.scenes[0].id === at.scene)
  const readonly = useStore((s) => s.readonly.includes(at.file))
  const playing = useStore((s) => s.playing)
  const preview = useStore((s) => s.preview)
  const jumpTo = useStore((s) => s.jumpTo)
  const cursor = useStore((s) => s.cursor)
  const issues = useIssues()

  // 开头的“清空画面”和结尾的去处不放在稿纸上，稿纸第 i 行对应的段落要加上开头那几段
  const frame = useMemo(() => frameOf(scene, first), [scene, first])
  /** 稿纸现在这份内容载入时藏起了什么。跟着稿纸走，不跟着剧本走：两边对不上时会弄丢去处、数错行。 */
  const held = useRef(frame)
  const read = (doc: Editor['state']['doc']) => {
    const { blocks, index } = fromDoc(doc, eol)
    return { blocks, index: index.map((n) => (n < 0 ? n : n + held.current.head.length)) }
  }
  const emitted = useRef(scene.blocks)
  const paper = useRef<HTMLDivElement>(null)
  const [slash, setSlash] = useState<Slash | null>(null)
  const [query, setQuery] = useState('')
  const [pickAt, setPickAt] = useState(0)
  const [moved, setMoved] = useState(false)
  const [speaker, setSpeaker] = useState<SpeakerTarget | null>(null)
  const [stranger, setStranger] = useState<Stranger | null>(null)
  const [fx, setFx] = useState<{ pos: number; x: number; y: number } | null>(null)
  const [bar, setBar] = useState<{ x: number; y: number } | null>(null)
  const [row, setRow] = useState<Row | null>(null)
  const find = useStore((s) => s.find)
  /** 按 Esc 关掉后，同一个斜杠不再弹出。 */
  const muted = useRef(-1)
  /** 从菜单里点“插入”时替作者打的那个斜杠，没用上就收走。 */
  const planted = useRef(-1)
  /** all：连同后面用来找的字一起收走。 */
  const unplant = (e: Editor, all = true) => {
    const from = planted.current
    if (from < 0 || e.isDestroyed || e.view.composing) return
    planted.current = -1
    const text = `/${all ? live.current.query : ''}`
    const { doc, tr } = e.state
    if (from + text.length <= doc.content.size && doc.textBetween(from, from + text.length) === text) e.view.dispatch(tr.delete(from, from + text.length))
  }

  const items = useMemo(() => (slash ? slashItems(query, ctx, slash.inline) : []), [slash, query, ctx])
  const live = useRef({ slash, query, items, pickAt, moved, stranger })
  live.current = { slash, query, items, pickAt, moved, stranger }
  outside.locked = readonly

  const openSpeaker = (editor: Editor, pos: number) => {
    const node = editor.state.doc.nodeAt(pos)
    const dom = editor.view.nodeDOM(pos) as HTMLElement | null
    if (node?.type.name !== 'line' || !dom) return
    const before: string[] = []
    editor.state.doc.nodesBetween(0, pos, (n) => {
      if (n.type.name === 'line' && n.attrs.speaker) before.unshift(n.attrs.speaker as string)
      return false
    })
    const names = [...new Set(before)]
    // 两个人对话时，接话的多半是另一个人
    const recent = names.length > 1 ? [names[1], names[0], ...names.slice(2)] : names
    const r = dom.querySelector('.who')!.getBoundingClientRect()
    setSpeaker({ pos, speaker: node.attrs.speaker as string | null, display: node.attrs.display as string | null, at: { x: r.left, y: r.bottom + 4, flip: r.top - 4 }, recent })
  }
  const linePos = (e: Editor) => {
    const { $from } = e.state.selection
    return $from.depth && $from.parent.type.name === 'line' ? $from.before(1) : -1
  }
  const setLine = (e: Editor, pos: number, attrs: Record<string, unknown>) => {
    const node = e.state.doc.nodeAt(pos)
    if (node) e.view.dispatch(e.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }))
  }

  /** 光标所在的一行。 */
  const rowNow = (e: Editor): { i: number; pos: number } => {
    const { selection, doc } = e.state
    const i = selection.$from.depth ? selection.$from.index(0) : Math.min(doc.resolve(selection.from).index(), doc.childCount - 1)
    return { i, pos: doc.resolve(0).posAtIndex(i) }
  }
  /** 这次改动自成一步撤销，不和前后打的字合在一起。 */
  const alone = (e: Editor, tr: Editor['state']['tr']) => {
    breakUndo()
    e.view.dispatch(tr.scrollIntoView())
    breakUndo()
    return true
  }
  const doubleRow = (e: Editor, { i, pos }: { i: number; pos: number }) => {
    const node = e.state.doc.child(i)
    return alone(e, e.state.tr.insert(pos + node.nodeSize, node))
  }
  const moveRow = (e: Editor, { i, pos }: { i: number; pos: number }, by: 1 | -1) => {
    const { doc, selection, tr } = e.state
    if (i + by < 0 || i + by >= doc.childCount) return true
    const node = doc.child(i)
    const to = by < 0 ? pos - doc.child(i - 1).nodeSize : pos + doc.child(i + 1).nodeSize
    // 光标在这一行里就跟着走，还停在原来的字旁边
    const inside = node.isTextblock && selection.$from.depth > 0 && selection.$from.index(0) === i && selection.$to.index(0) === i
    tr.delete(pos, pos + node.nodeSize).insert(to, node)
    tr.setSelection(inside ? TextSelection.create(tr.doc, to + selection.from - pos, to + selection.to - pos) : node.isTextblock ? TextSelection.create(tr.doc, to + 1 + node.content.size) : NodeSelection.create(tr.doc, to))
    return alone(e, tr)
  }
  const dropRow = (e: Editor, { i, pos }: { i: number; pos: number }) => {
    const { doc, tr, schema } = e.state
    const end = pos + doc.child(i).nodeSize
    // 稿纸上至少留一个空行
    if (doc.childCount > 1) tr.delete(pos, end)
    else tr.replaceWith(pos, end, schema.nodeFromJSON(emptyLine()))
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))))
    return alone(e, tr)
  }
  /** 不想插入了：以后这个斜杠不再弹出；是菜单替作者打的就删掉。 */
  const hush = () => {
    const s = live.current.slash
    const e = editorRef.current
    if (!s || !e) return
    muted.current = s.from
    unplant(e)
    setSlash(null)
  }

  const keys = useRef<Record<string, (e: Editor) => boolean>>({})
  keys.current = {
    Enter: (e) => {
      const { selection, tr, schema } = e.state
      if (selection instanceof NodeSelection && selection.node.isBlock) {
        // 结束、跳转、选项后面的内容演不到，所以在它们前面接着写
        const pos = isEnd(selection.node) ? selection.from : selection.to
        // 后面已经有空行等着，就用那一行
        const next = pos === selection.to ? tr.doc.nodeAt(pos) : null
        if (next?.type.name === 'line' && !next.content.size) {
          e.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
          return true
        }
        tr.insert(pos, schema.nodeFromJSON(emptyLine()))
        e.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
        return true
      }
      const { $from, $to, empty } = selection
      if ($from.parent.type.name === 'note') {
        const pos = $from.after(1)
        tr.insert(pos, schema.nodeFromJSON(emptyLine()))
        e.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView())
        return true
      }
      if ($from.parent.type.name !== 'line' || !$from.sameParent($to)) return false
      if (empty && !$from.parent.content.size && $from.parent.attrs.speaker !== null) {
        setLine(e, $from.before(1), { speaker: null, display: null, src: null })
        return true
      }
      const same = $to.parentOffset < $to.parent.content.size && $from.parentOffset > 0
      const { speaker: who, display } = $from.parent.attrs
      tr.deleteSelection()
      tr.split(tr.mapping.map($from.pos), 1, [{ type: schema.nodes.line, attrs: { speaker: same ? who : null, display: same ? display : null, src: null } }])
      if ($from.parentOffset === 0 && $from.parent.content.size) {
        // 在行首按回车：上面空出一行旁白，这一行原样下移
        const top = $from.before(1)
        const old = $from.parent.attrs
        tr.setNodeMarkup(top, undefined, { speaker: null, display: null, src: null }).setNodeMarkup(top + 2, undefined, old)
      }
      e.view.dispatch(tr.scrollIntoView())
      return true
    },
    'Shift-Enter': (e) => {
      if (linePos(e) < 0) return false
      e.commands.insertContent({ type: 'fx', attrs: { tag: { name: 'r', attrs: [] }, raw: '[r]' } })
      return true
    },
    'Mod-Enter': () => {
      void playFrom(at, useStore.getState().cursor)
      return true
    },
    Backspace: (e) => {
      const { selection } = e.state
      const pos = linePos(e)
      if (pos < 0 || !selection.empty || selection.$from.parentOffset) return false
      if (selection.$from.parent.attrs.speaker === null) return false
      setLine(e, pos, { speaker: null, display: null })
      return true
    },
    Tab: (e) => {
      const pos = linePos(e)
      if (live.current.stranger?.pos === pos) adopt()
      else if (pos >= 0) openSpeaker(e, pos)
      return true
    },
    'Mod-d': (e) => doubleRow(e, rowNow(e)),
    'Alt-ArrowUp': (e) => moveRow(e, rowNow(e), -1),
    'Alt-ArrowDown': (e) => moveRow(e, rowNow(e), 1),
    'Mod-Shift-k': (e) => dropRow(e, rowNow(e)),
  }

  const editor = useEditor({
    extensions: [Document, Text, Line, Fx, Card, Choice, Note, Code, Looks, Gapcursor, Dropcursor.configure({ color: 'var(--accent)', width: 2 }), Keys.configure({ run: keys })],
    content: toDoc(frame.body),
    editable: !readonly,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: 'script', spellcheck: 'false', 'aria-label': '剧本' },
      clipboardTextSerializer: (slice, view) => textOfSlice(slice, view.state.schema),
      handlePaste: (view, e) => {
        const text = e.clipboardData?.getData('text/plain')
        if (!text || e.clipboardData?.getData('text/html').includes('data-pm-slice')) return false
        view.dispatch(view.state.tr.replaceSelection(sliceOfText(text, view.state.schema)).scrollIntoView())
        return true
      },
      handleDrop: (_, e) => {
        if (!e.dataTransfer?.files.length) return false
        toast('立绘拖到“角色”页，背景、CG 和声音拖到“素材”页，剧本里就能选到')
        return true
      },
      handleKeyDown: (view, e) => {
        // 按住不放只算一次，免得一口气多出或少掉好多行
        if (e.repeat && ['Ctrl+D', 'Ctrl+Shift+K'].includes(keyOf(e))) return true
        // 选着卡片直接打字（中文输入法报的是 Process）：字写到卡片旁边的空行里，不把卡片顶掉
        if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Process')) besideCard(view)
        const s = live.current
        if (!s.slash || e.isComposing) return false
        if (e.key === 'Escape') {
          hush()
          return true
        }
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && s.items.length) {
          setMoved(true)
          setPickAt((n) => (n + (e.key === 'ArrowDown' ? 1 : s.items.length - 1)) % s.items.length)
          return true
        }
        // 句子中间的斜杠可能就是标点，没挑过就不抢回车
        if ((e.key === 'Enter' && (!s.slash.inline || s.moved)) || e.key === 'Tab') {
          // 没找到时回车不换行，免得打错的字留成一句台词
          if (!s.items.length) return !s.slash.inline
          choose(s.items[s.pickAt] ?? s.items[0])
          return true
        }
        return false
      },
      handleClickOn: (view, _pos, node, nodePos, event) => {
        // 右键另有菜单
        if (event.button) return false
        const t = event.target as HTMLElement
        if (node.type.name === 'line' && t.closest('.who')) {
          openSpeaker(editorRef.current!, nodePos)
          return true
        }
        if (node.type.name === 'fx') {
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)))
          setFx({ pos: nodePos, x: event.clientX - 20, y: event.clientY + 16 })
          return true
        }
        return false
      },
      handleDOMEvents: {
        compositionend: () => {
          setTimeout(() => {
            if (!editorRef.current) return
            detect(editorRef.current)
            trackStranger(editorRef.current)
          })
          return false
        },
      },
    },
    onUpdate: ({ editor: e, transaction }) => {
      if (transaction.getMeta('sync')) return
      const { blocks } = fromDoc(e.state.doc, eol)
      editDocs((d) => {
        const next = setBody(d, at, blocks, held.current)
        const all = getScene(next, at)!.blocks
        emitted.current = all
        // 替作者补上的收尾也要记住
        if (!held.current.tail.length) held.current = { ...held.current, tail: all.slice(held.current.head.length + blocks.length) }
        return next
      }, `type:${at.scene}`)
      detect(e as Editor)
    },
    onSelectionUpdate: ({ editor: e, transaction }) => {
      if (transaction.getMeta('sync') && !e.isFocused) return
      const sel = e.state.selection
      const i = sel.$from.depth ? sel.$from.index(0) : e.state.doc.resolve(sel.from).index()
      const { index, blocks } = read(e.state.doc)
      let b = index[i] ?? -1
      for (let k = i; b < 0 && k < index.length; k++) b = index[k]
      // 停在最后的空行上：算在全部内容之后
      useStore.setState({ cursor: b < 0 ? held.current.head.length + blocks.length : b })
      const line = sel instanceof TextSelection && !sel.empty && sel.$from.sameParent(sel.$to) && sel.$from.parent.type.name === 'line'
      if (!line) return setBar(null)
      const a = e.view.coordsAtPos(sel.from)
      const z = e.view.coordsAtPos(sel.to)
      setBar({ x: (a.left + (z.top === a.top ? z.left : a.left + 200)) / 2, y: a.top })
    },
    onTransaction: ({ editor: e }) => {
      trackSlash(e as Editor)
      trackStranger(e as Editor)
    },
    onFocus: () => {
      active.insertSource = null
      outside.cursor = -1
    },
    // 切到别的窗口时焦点还算在稿纸上，回来接着挑
    onBlur: ({ editor: e }) => {
      if (document.activeElement !== e.view.dom) unplant(e as Editor)
    },
  })
  const editorRef = useRef<Editor | null>(null)
  editorRef.current = editor

  function trackSlash(e: Editor) {
    const { selection } = e.state
    const { $from, empty } = selection
    const close = () => {
      if (live.current.slash) setSlash(null)
      if (planted.current < 0) return
      // 光标还在斜杠后面，是接着往下写了，那些字要留着
      const on = Math.min(planted.current, e.state.doc.content.size)
      unplant(e, !($from.depth && $from.pos > on && $from.start() === e.state.doc.resolve(on).start()))
    }
    if (!empty || !$from.depth || $from.parent.type.name !== 'line') return close()
    const before = $from.parent.textBetween(0, $from.parentOffset, '', '\ufffc')
    const m = /^([/、])([^\s/、]{0,12})$/.exec(before) ?? /([/])([^\s/，。！？、]{0,8})$/.exec(before)
    if (!m) {
      muted.current = -1
      return close()
    }
    const from = $from.pos - m[2].length - 1
    if (muted.current === from) return
    const c = e.view.coordsAtPos(from)
    setQuery(m[2])
    setPickAt(0)
    if (live.current.slash?.from !== from) setMoved(false)
    setSlash({ from, to: $from.pos, inline: before.length > m[0].length, at: { x: c.left, y: c.bottom + 6, flip: c.top - 6 } })
  }
  /** 光标所在的旁白以“老师：”开头：问要不要让老师来说。 */
  function trackStranger(e: Editor) {
    if (e.view.composing) return
    // 没在写字就不问，比如正在查找
    if (!e.isFocused) return setStranger(null)
    const { $from, empty } = e.state.selection
    const line = empty && $from.depth && $from.parent.type.name === 'line' && $from.parent.attrs.speaker === null ? $from.parent : null
    const first = line?.firstChild
    const name = first?.isText ? speakerIn(first.text!)?.name : undefined
    const { project } = useStore.getState()
    const known = project.characters.some((c) => c.name === name)
    if (!name || project.notNames?.includes(name) || (!known && nameProblem(name, takenNames(project)))) return setStranger(null)
    const pos = $from.before(1)
    const c = e.view.coordsAtPos(pos + 1)
    const end = e.view.coordsAtPos($from.end())
    const at = { x: c.left, y: end.bottom + 6, flip: c.top - 6 }
    setStranger((was) => (was?.pos === pos && was.name === name && was.known === known && was.at.y === at.y ? was : { pos, name, known, at }))
  }
  function adopt() {
    const e = editorRef.current
    const s = live.current.stranger
    const line = s && e?.state.doc.nodeAt(s.pos)
    const hit = line?.firstChild?.isText ? speakerIn(line.firstChild.text!) : null
    setStranger(null)
    if (!e || !s || !line || !hit) return
    // 先改这一行，光标留在原处；登记角色时再把别处的同名句子一起认出来
    const cut = line.firstChild!.text!.length - hit.rest.length
    e.view.dispatch(e.state.tr.delete(s.pos + 1, s.pos + 1 + cut).setNodeMarkup(s.pos, undefined, { ...line.attrs, speaker: s.name }))
    e.view.focus()
    if (!s.known) void createCharacter(s.name)
  }
  function choose(i: SlashItem) {
    const s = live.current.slash
    const e = editorRef.current
    if (!s || !e) return
    planted.current = -1
    e.view.dispatch(e.state.tr.delete(s.from, s.to))
    setSlash(null)
    if (i.source) insertSource(i.source)
    else void insertEntry(i.entry!)
  }

  /** 行首打出“栞：”或“【栞】”就自动变成栞的台词；打完 [大字] 这样的标签就变成效果。 */
  function detect(e: Editor) {
    if (e.view.composing) return
    const { $from, empty } = e.state.selection
    if (!empty || !$from.depth || $from.parent.type.name !== 'line') return
    const before = $from.parent.textBetween(0, $from.parentOffset, '', '\ufffc')
    const m = /^(?:([^：:\ufffc]{1,12})[：:]|【([^【】/\ufffc]{1,12})】)$/.exec(before)
    const name = m && (m[1] ?? m[2])
    const pos = $from.before(1)
    if (name && $from.parent.attrs.speaker === null && useStore.getState().project.characters.some((c) => c.name === name)) {
      const tr = e.state.tr.delete(pos + 1, $from.pos)
      e.view.dispatch(tr.setNodeMarkup(pos, undefined, { ...$from.parent.attrs, speaker: name }))
      return
    }
    const t = /\[([^[\]\ufffc]+)\]$/.exec(before)
    const tag = t && readTag(t[0], 1, ']')?.tag
    if (tag && (STYLED[tag.name] || ['正常字', '停顿', 'l', 'r', 'ruby', 'wait', 'delay', 'font'].includes(tag.name)))
      e.view.dispatch(e.state.tr.replaceWith($from.pos - t[0].length, $from.pos, e.state.schema.nodes.fx.create({ tag, raw: t[0] })))
  }

  useEffect(() => {
    active.editor = editor
    active.insertSource = null
    return () => {
      if (editor) unplant(editor)
      if (active.editor === editor) active.editor = null
    }
  }, [editor])

  // 撤销、源码、别处的改动：只替换不同的部分，光标留在原处
  useEffect(() => {
    if (!editor || scene.blocks === emitted.current) return
    emitted.current = scene.blocks
    held.current = frame
    const next = editor.schema.nodeFromJSON(toDoc(frame.body))
    const { doc, tr } = editor.state
    const start = doc.content.findDiffStart(next.content)
    if (start === null) return
    let { a, b } = doc.content.findDiffEnd(next.content)!
    const overlap = start - Math.min(a, b)
    if (overlap > 0) {
      a += overlap
      b += overlap
    }
    // 整段整段地换，避免把两段的头尾拼在一起。不同之处可能在一句话中间，要问的是它在第几行，不是行里第几段字
    const from = doc.resolve(start).index(0)
    const to = doc.resolve(Math.min(a, doc.content.size)).indexAfter(0)
    const nTo = next.resolve(Math.min(b, next.content.size)).indexAfter(0)
    const offset = (d: typeof doc, i: number) => d.resolve(0).posAtIndex(i)
    const list = []
    for (let k = from; k < nTo; k++) list.push(next.child(k))
    // 光标所在的行也被换掉时，还停在那一行，离行尾一样远
    const { selection } = editor.state
    const row = selection.$from.depth ? selection.$from.index(0) : doc.resolve(selection.from).index()
    tr.replaceWith(offset(doc, from), offset(doc, to), Fragment.from(list))
    if (row >= from && row < to && list.length) {
      const now = Math.min(row, nTo - 1)
      const pos = offset(tr.doc, now)
      const node = tr.doc.child(now)
      const left = selection.$from.depth ? selection.$from.parent.content.size - selection.$from.parentOffset : 0
      tr.setSelection(node.isTextblock ? TextSelection.create(tr.doc, pos + 1 + Math.max(0, node.content.size - left)) : NodeSelection.create(tr.doc, pos))
    }
    editor.view.dispatch(tr.setMeta('sync', true).setMeta('addToHistory', false))
  }, [editor, scene.blocks, frame])

  // 正在播放的行、有问题的行
  useEffect(() => {
    if (!editor) return
    const { index } = read(editor.state.doc)
    outside.playing = playing && playing.scene === at.scene && playing.file === at.file ? index.indexOf(playing.block) : -1
    outside.problems = new Map(issues.filter((i) => i.scene?.scene === at.scene && i.scene.file === at.file && i.block !== undefined && i.level !== 'todo').map((i) => [index.indexOf(i.block!), i.text]))
    editor.view.dispatch(editor.state.tr.setMeta(looksKey, true).setMeta('sync', true))
    if (outside.playing >= 0 && !editor.isFocused) editor.view.dom.children[outside.playing]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [editor, playing, issues, at, eol])

  // 正在找的字
  useEffect(() => {
    if (!editor || (!find?.q && !outside.find)) return
    const here = find?.hit?.scene === at.scene && find.hit.file === at.file ? find.hit : null
    outside.find = find?.q ? { q: find.q, row: here ? read(editor.state.doc).index.indexOf(here.block) : -1, item: here?.item ?? -1, from: here?.from ?? -1 } : null
    editor.view.dispatch(editor.state.tr.setMeta(looksKey, true).setMeta('sync', true))
  }, [editor, find?.q, find?.hit, scene.blocks, at])

  // F2 改这一场的标题
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keyOf(e) !== 'F2' || e.defaultPrevented || busy()) return
      e.preventDefault()
      document.querySelector<HTMLInputElement>('.scene-title')?.select()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  // 光标在源码里时，剧本这边标出对应的一行
  useEffect(() => {
    if (!editor) return
    const n = editor.view.dom.contains(document.activeElement) ? -1 : read(editor.state.doc).index.indexOf(cursor)
    if (n === outside.cursor) return
    outside.cursor = n
    editor.view.dispatch(editor.state.tr.setMeta(looksKey, true).setMeta('sync', true))
    if (n >= 0) editor.view.dom.children[n]?.scrollIntoView({ block: 'nearest' })
  }, [editor, cursor, scene.blocks, eol])

  /** 把光标放到第 block 段那一行，返回是稿纸上的第几行。 */
  const aim = (e: Editor, block: number) => {
    const { doc, tr } = e.state
    const { index } = read(doc)
    // 去处不在稿纸里，要看它就看最后一行
    const i = block > Math.max(...index) ? index.length - 1 : Math.max(0, index.indexOf(block))
    const pos = doc.resolve(0).posAtIndex(i)
    const node = doc.child(i)
    e.view.dispatch(tr.setSelection(node.isTextblock ? TextSelection.create(doc, pos + 1 + node.content.size) : NodeSelection.create(doc, pos)))
    return i
  }
  useEffect(() => {
    if (!editor) return
    active.aim = (block) => void aim(editor, block)
    return () => {
      active.aim = null
    }
  }, [editor])
  useEffect(() => {
    if (!editor || !jumpTo || Date.now() - jumpTo.n > 3000) return
    const i = aim(editor, jumpTo.block)
    // 卡片是随后才画出来的，等它们就位再滚动
    const t = setTimeout(() => {
      if (!jumpTo.quiet) editor.view.focus()
      editor.view.dom.children[i]?.scrollIntoView({ block: jumpTo.quiet ? 'nearest' : 'center' })
    }, 60)
    return () => clearTimeout(t)
  }, [editor, jumpTo, eol])

  if (!editor) return null

  const rowAt = (y: number): Row | null => {
    const { doc } = editor.state
    const box = paper.current!.getBoundingClientRect()
    let pos = 0
    for (let i = 0; i < doc.childCount; i++) {
      const r = editor.view.dom.children[i]?.getBoundingClientRect()
      if (r && y >= r.top - 2 && y <= r.bottom + 2) return { i, pos, top: r.top - box.top, height: r.height }
      pos += doc.child(i).nodeSize
    }
    return null
  }
  const hover = (e: React.MouseEvent) => {
    if (e.buttons || document.querySelector('.menu')) return
    const r = rowAt(e.clientY)
    if (r && (row?.i !== r.i || row.top !== r.top || row.pos !== r.pos)) setRow(r)
  }
  const blockOf = (i: number) => {
    const { index } = read(editor.state.doc)
    for (let k = i; k < index.length; k++) if (index[k] >= 0) return index[k]
    return Math.max(0, scene.blocks.length - 1)
  }
  /** 菜单开着的时候剧本变了（比如在别处改过），行号就对不上了，不做。 */
  const steady = (items: (MenuItem | null)[]) => {
    const { doc } = editor.state
    return items.map((i) => i && { ...i, run: () => (editor.state.doc === doc ? i.run() : toast('剧本刚刚变过，请再点一次')) })
  }
  const rowMenu = (r: Row): (MenuItem | null)[] => {
    const { doc, schema } = editor.state
    const node = doc.child(r.i)
    const line = node.type.name === 'line'
    return steady([
      { label: '从这里播放', icon: 'play', hint: 'Ctrl+回车', run: () => void playFrom(at, blockOf(r.i)) },
      { label: '插入背景、角色、音乐…', icon: 'plus', hint: '/', disabled: readonly, run: () => {
        const { tr } = editor.state
        const blank = line && !node.content.size
        const to = isEnd(node) ? r.pos : r.pos + node.nodeSize
        if (!blank) tr.insert(to, schema.nodeFromJSON(emptyLine()))
        const from = (blank ? r.pos : to) + 1
        planted.current = from
        breakUndo()
        editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, from)).insertText('/').scrollIntoView())
        editor.view.focus()
      } },
      ...(line ? [{ label: '换说话人…', icon: 'role' as const, hint: 'Tab', disabled: readonly, run: () => openSpeaker(editor, r.pos) }] : []),
      null,
      { label: '在上面加一行', icon: 'plus', disabled: readonly, run: () => {
        const tr = editor.state.tr.insert(r.pos, schema.nodeFromJSON(emptyLine()))
        alone(editor, tr.setSelection(TextSelection.create(tr.doc, r.pos + 1)))
        editor.view.focus()
      } },
      { label: '再来一份', icon: 'copy', hint: 'Ctrl+D', disabled: readonly, run: () => void doubleRow(editor, r) },
      { label: '上移', icon: 'up', hint: 'Alt+↑', disabled: readonly || r.i === 0, run: () => void moveRow(editor, r, -1) },
      { label: '下移', icon: 'lower', hint: 'Alt+↓', disabled: readonly || r.i === doc.childCount - 1, run: () => void moveRow(editor, r, 1) },
      { label: '从这里切成新场景', icon: 'fork', disabled: readonly || r.i === 0, run: async () => {
        const title = await promptBox({ title: '切成新场景', label: '新场景的标题', yes: '切开' })
        if (!title) return
        let to = at
        change((s) => {
          const [docs, ref] = splitScene(s.docs, at, blockOf(r.i), title)
          to = ref
          return { docs }
        })
        goTo(to)
      } },
      null,
      { label: '删除这一行', icon: 'trash', hint: 'Ctrl+Shift+K', bad: true, disabled: readonly, run: () => {
        dropRow(editor, r)
        editor.view.focus()
      } },
    ])
  }
  /** 去掉一处文字效果，连同后面配对的“正常字”一起。 */
  const dropFx = (pos: number) => {
    const { doc, tr } = editor.state
    const $p = doc.resolve(pos)
    let end = -1
    $p.parent.forEach((c, o) => {
      const p = $p.start() + o
      if (end < 0 && p > pos && c.type.name === 'fx' && (c.attrs.tag as Tag).name === '正常字') end = p
    })
    if (end >= 0 && STYLED[(doc.nodeAt(pos)!.attrs.tag as Tag).name]) tr.delete(end, end + 1)
    editor.view.dispatch(tr.delete(pos, pos + 1))
    setFx(null)
    editor.view.focus()
  }
  /** 稿纸上的右键菜单。选着一段字就对那段字，否则对鼠标下面的这一行。 */
  const paperMenu = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, select, .pop, .scene-foot')) return
    if (row && t.closest('.row-tools')) return showMenu(e, rowMenu(row))
    const { view } = editor
    const focus = () => view.focus()
    const clip = () => clipMenu({ some: !view.state.selection.empty, readonly, focus, all: () => void editor.chain().focus().selectAll().run() })
    const r = t.closest('.script') ? rowAt(e.clientY) : null
    if (!r) return showMenu(e, [...clip(), null, { label: '播放这一场', icon: 'play', run: () => void playFrom(at, 0) }])
    const { selection, doc, tr } = view.state
    const node = doc.child(r.i)
    const hit = view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos ?? r.pos + 1
    if (selection.empty || hit < selection.from || hit > selection.to)
      view.dispatch(tr.setSelection(node.isTextblock ? TextSelection.create(doc, Math.max(r.pos + 1, Math.min(hit, r.pos + 1 + node.content.size))) : NodeSelection.create(doc, r.pos)))
    else if (selection.$from.index(0) !== selection.$to.index(0) && !(selection instanceof NodeSelection))
      return showMenu(e, [...clip(), null, { label: '从这里播放', icon: 'play', run: () => void playFrom(at, blockOf(r.i)) }, null, { label: '删除选中的', icon: 'trash', hint: 'Delete', bad: true, disabled: readonly, run: () => void editor.chain().focus().deleteSelection().run() }])
    const chip = t.closest('.fx')
    let fxPos = -1
    if (chip) node.forEach((_, o) => void (view.nodeDOM(r.pos + 1 + o) === chip && (fxPos = r.pos + 1 + o)))
    showMenu(e, [
      ...(fxPos < 0 ? [] : steady([
        { label: '改这个效果', icon: 'edit' as const, disabled: readonly, run: () => setFx({ pos: fxPos, x: e.clientX - 20, y: e.clientY + 16 }) },
        { label: '去掉这个效果', icon: 'close' as const, disabled: readonly, run: () => dropFx(fxPos) },
        null,
      ])),
      ...clip(),
      null,
      ...rowMenu(r),
    ])
  }

  const fxNode = fx ? editor.state.doc.nodeAt(fx.pos) : null
  const wrap = (id: string) => () => void insertEntry(entryById(id))

  return (
    <main className="page script-page">
      <SceneHead at={at} />
      <InsertBar />
      {readonly && <p className="notice">这个文件的编码无法原样保存，只能查看。请在别的编辑器里另存为 UTF-8。</p>}
      {issues.some((i) => i.lost && i.scene?.scene === at.scene && i.scene.file === at.file) && <Lost at={at} />}
      <div className="paper-scroll" onMouseMove={hover} onMouseLeave={() => document.querySelector('.menu') || setRow(null)}>
        <div className="desk">
          <div className="paper" ref={paper} onContextMenu={paperMenu}>
            {row && (
              <div className="row-tools" style={{ top: row.top, height: Math.min(row.height, 40) }}>
                <button type="button" title="从这里播放" onClick={() => void playFrom(at, blockOf(row.i))}>
                  <Icon name="play" size={13} />
                </button>
                <button
                  type="button"
                  title="拖动换位置，点击看更多"
                  draggable
                  onClick={(e) => showMenu({ clientX: e.clientX, clientY: e.clientY + 8, preventDefault: () => {} }, rowMenu(row))}
                  onDragStart={(e) => {
                    const { view } = editor
                    const sel = NodeSelection.create(view.state.doc, row.pos)
                    view.dispatch(view.state.tr.setSelection(sel))
                    view.dragging = { slice: sel.content(), move: true }
                    e.dataTransfer.effectAllowed = 'move'
                    e.dataTransfer.setData('text/plain', ' ')
                    const el = view.dom.children[row.i]
                    if (el) e.dataTransfer.setDragImage(el, 0, 10)
                  }}
                  // 在稿纸外面松手，这次拖动就作废
                  onDragEnd={() => void (editor.view.dragging = null)}
                >
                  <Icon name="grip" size={15} />
                </button>
              </div>
            )}
            <EditorContent editor={editor} />
            {!readonly && <Guide at={at} body={frame.body} editor={editor} />}
            {frame.body.length + frame.tail.length > 0 && <SceneFoot at={at} blank={!frame.body.length} readonly={readonly} />}
            <div
              className="paper-rest"
              onMouseDown={(e) => {
                // 点剧本下面的空白处接着写
                e.preventDefault()
                const { doc, schema, tr } = editor.state
                const last = doc.lastChild!
                if (last.type.name === 'line') return editor.chain().focus('end').run()
                const endCard = isEnd(last)
                const pos = endCard ? doc.content.size - last.nodeSize : doc.content.size
                const prev = endCard && doc.childCount > 1 ? doc.child(doc.childCount - 2) : null
                if (prev?.type.name === 'line' && !prev.content.size) editor.view.dispatch(tr.setSelection(TextSelection.create(doc, pos - 1)))
                else {
                  tr.insert(pos, schema.nodeFromJSON(emptyLine()))
                  editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)))
                }
                editor.view.focus()
              }}
            />
          </div>
          <StagePane at={at} readonly={readonly} />
        </div>
      </div>
      {slash && <SlashMenu at={slash.at} items={items} cursor={pickAt} onHover={setPickAt} onPick={choose} onClose={hush} />}
      {stranger && !slash && !speaker && <StrangerHint target={stranger} onPick={adopt} onClose={() => setStranger(null)} onRefuse={() => {
        const { name } = live.current.stranger!
        setStranger(null)
        editProject((p) => ({ ...p, notNames: [...(p.notNames ?? []), name] }))
      }} />}
      {speaker && (
        <SpeakerMenu
          target={speaker}
          onClose={() => {
            setSpeaker(null)
            editor.view.focus()
          }}
          onPick={(who, as) => {
            setLine(editor, speaker.pos, { speaker: who, display: as })
            const node = editor.state.doc.nodeAt(speaker.pos)
            setSpeaker(null)
            if (node) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, speaker.pos + 1 + node.content.size)))
            editor.view.focus()
          }}
        />
      )}
      {fx && fxNode?.type.name === 'fx' && (
        <Popover at={{ x: fx.x, y: fx.y }} onClose={() => setFx(null)} className="fx-pop">
          <h4>{(fxNode.attrs.tag as Tag).name === '正常字' ? '效果到这里为止' : formatTag(fxNode.attrs.tag as Tag)}</h4>
          <TagForm tag={fxNode.attrs.tag as Tag} onChange={(tag) => editor.view.dispatch(editor.state.tr.setNodeMarkup(fx.pos, undefined, { tag, raw: formatTag(tag) }))} />
          <Button
            small
            icon="trash"
            onClick={() => dropFx(fx.pos)}
          >
            去掉这个效果
          </Button>
        </Popover>
      )}
      {bar && !readonly && (
        <div className="style-bar" style={{ left: Math.max(200, bar.x), top: bar.y }} onMouseDown={(e) => e.preventDefault()}>
          {(['big', 'small', 'red', 'gold', 'shake', 'wave', 'pulse', 'rainbow', 'slow', 'fast', 'ruby'] as const).map((id) => (
            <button key={id} type="button" title={entryById(id).summary} onClick={wrap(id)}>
              {id === 'ruby' ? '注音' : id === 'slow' ? '慢' : id === 'fast' ? '快' : <span className={`t-${id}`}>{entryById(id).title[0]}</span>}
            </button>
          ))}
        </div>
      )}
      {preview !== 'off' && playing && playing.scene !== at.scene && (
        <div className="elsewhere">
          正在播放“{ctx.scenes.find((s) => s.file === playing.file && s.id === playing.scene)?.title}”
          <Button small onClick={() => goTo({ file: playing.file, scene: playing.scene }, playing.block)}>去看</Button>
          <Button small icon="stop" title="关掉预览" onClick={() => void stopPreview()} />
        </div>
      )}
    </main>
  )
}

function SceneHead({ at }: { at: SceneRef }) {
  const docs = useStore((s) => s.docs)
  const project = useStore((s) => s.project)
  const scene = getScene(docs, at)!
  const readonly = useStore((s) => s.readonly.includes(at.file))
  const from = useMemo(() => buildEdges(docs).filter((e) => e.to?.file === at.file && e.to.scene === at.scene), [docs, at])
  const lines = scene.blocks.filter((b) => b.type === 'line').length
  return (
    <header className="scene-head">
      <div>
        <span className="crumb">{project.chapters.find((c) => c.file === at.file)?.title}</span>
        <CommitInput className="scene-title" readOnly={readonly} value={scene.title} onCommit={(v) => editDocs((d) => retitleScene(d, at, v))} problem={(v) => (v ? '' : '标题不能为空')} />
      </div>
      <div className="scene-from">
        {from.length ? '来自 ' : ''}
        {from.slice(0, 3).map((e, i) => (
          <button key={i} type="button" onClick={() => goTo(e.from, Infinity)}>
            {getScene(docs, e.from)?.title}
            {e.kind === 'choice' && e.label ? `（${e.label}）` : ''}
          </button>
        ))}
        <span>{lines} 句</span>
      </div>
      <Button icon="play" onClick={() => void playFrom(at, 0)}>
        播放这一场
      </Button>
    </header>
  )
}

const BAR = ['bg', 'char', 'ev', 'bgm', 'se'] as const
const BAR2 = ['choice', 'if', 'set', 'jump'] as const
const CAMERA = ['quake', 'thud', 'rumble', null, 'closeup', 'pan', 'closeupend', null, 'dim', 'whiten', 'undim', 'flash', 'flashred', null, 'memory', 'memoryend', 'letterbox', 'letterboxend', 'glitch', null, 'wait', 'msgoff', 'initscene']
function InsertBar() {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const icon = { char: 'role', bg: 'image', ev: 'star', bgm: 'music', se: 'sound', choice: 'fork', if: 'fork', set: 'heart', jump: 'jump' } as const
  const one = (id: keyof typeof icon) => (
    <Button key={id} small tone="quiet" icon={icon[id]} title={entryById(id).summary} onClick={() => void insertEntry(entryById(id))}>
      {entryById(id).title}
    </Button>
  )
  return (
    <div className="insert-bar" onMouseDown={(e) => e.preventDefault()}>
      {BAR.map(one)}
      <Button
        small
        tone="quiet"
        icon="camera"
        onClick={() => {
          const r = document.querySelector('.insert-bar .icon-camera')?.getBoundingClientRect() ?? document.querySelector('.insert-bar')!.getBoundingClientRect()
          setMenu({ x: r.left, y: r.bottom + 6 })
        }}
      >
        <span className="icon-camera">镜头与画面</span>
      </Button>
      <i />
      {BAR2.map(one)}
      <span className="tip">行首打 / 也能插入，Tab 选说话人，右键看更多</span>
      {menu && <Menu at={menu} onClose={() => setMenu(null)} items={CAMERA.map((id) => (id ? { label: entryById(id).title, run: () => void insertEntry(entryById(id)) } : null))} />}
    </div>
  )
}

/** 没有路线走到这一场时，在上方提醒，并给一个马上能接的办法。 */
function Lost({ at }: { at: SceneRef }) {
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  const prev = joinPoint(project, docs, at)
  return (
    <p className="notice lost">
      <span>还没有哪一场接到这里，玩家玩不到这一场。</span>
      {prev && (
        <Button small icon="right" onClick={() => editDocs((d) => setNext(d, prev, { file: at.file, id: at.scene }))}>
          接在“{getScene(docs, prev)?.title}”后面
        </Button>
      )}
      <Button small icon="map" tone="quiet" onClick={() => useStore.setState({ page: 'graph' })}>去故事图里接</Button>
    </p>
  )
}

/** 还没写台词时，在稿纸上用半透明的字教人按什么顺序写。写下第一句就消失。 */
function Guide({ at, body, editor }: { at: SceneRef; body: Block[]; editor: Editor }) {
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  if (body.some((b) => b.type !== 'tags')) return null
  const stage = stageAt(project, docs, at, getScene(docs, at)!.blocks.length)
  const who = project.characters[0]?.name ?? SHIORI
  const place = stage.background || stage.picture !== null
  // 接着上一场演，这一场自己还没布置
  const set = !body.length && place && stage.actors.length > 0
  const add = (id: string) => () => void insertEntry(entryById(id), true)
  const known = project.characters.some((c) => c.name === who)
  return (
    <div
      className="guide"
      onMouseDown={(e) => {
        e.preventDefault()
        editor.commands.focus('end')
      }}
    >
      <p>{set ? '画面还是上一场留下的样子，直接写台词就行：' : '玩家从上往下看，所以先布置画面，再写台词：'}</p>
      {!place && (
        <button type="button" onClick={add('bg')}>
          <span className="card"><Icon name="image" size={15} /><b>放一张背景</b></span>
          <em>先让玩家知道这是哪里</em>
        </button>
      )}
      {!stage.actors.length && (
        <button type="button" onClick={add('char')}>
          <span className="card"><Icon name="role" size={15} /><b>让角色上场</b></span>
          <em>人站进画面里，旁白开场的话可以晚点再加</em>
        </button>
      )}
      <div className="line">
        <span className="who">{who}</span>
        <span className="say">你还没回去吗？<em>{set ? '要换地方，再点上面的“背景”' : '最后写台词。说这句时，上面的背景和人都已经在了'}</em></span>
      </div>
      <p>
        {known ? `写成“${who}：你还没回去吗？”，会自动分出是谁说的` : `写成“${who}：你还没回去吗？”，再按 Tab，这句就归${who}说`}。已经有稿子就
        <button type="button" className="link" onClick={() => useStore.setState({ dialog: 'import' })}>整篇导入</button>
      </p>
    </div>
  )
}

const endName = (docs: Docs, at: SceneRef, name: string): Docs =>
  mapScene(setNext(docs, at, null), at, (s, eol) => {
    const end = sceneEnd(s)
    const b = end.kind === 'ending' ? s.blocks[end.block] : null
    if (end.kind !== 'ending' || b?.type !== 'tags') return s
    return { ...s, blocks: s.blocks.with(end.block, makeTags(b.tags.map((t) => (t === end.tag ? withAttr(t, 'name', name || undefined) : t)), eol, b.lead)) }
  })

/** 稿纸最下面：这一场演完去哪。 */
function SceneFoot({ at, blank, readonly }: { at: SceneRef; blank: boolean; readonly: boolean }) {
  const docs = useStore((s) => s.docs)
  const scene = getScene(docs, at)!
  const end = sceneEnd(scene)
  const doc = docs.get(at.file)!
  const next = doc.scenes[doc.scenes.findIndex((s) => s.id === at.scene) + 1]
  const go = useMemo(() => buildEdges(docs).filter((e) => e.from.file === at.file && e.from.scene === at.scene && e.to), [docs, at])
  const values = useStore((s) => s.project.values.length > 0)
  const pick = (t: Tag) => {
    const c = ctxNow()
    const to = c.scenes.find((s) => s.id === attr(t, 'target') && s.file === (attr(t, 'storage') || at.file))
    editDocs((d) => setNext(d, at, to ? { file: to.file, id: to.id } : null))
  }
  // 空白的一场先不提去处
  if (blank && end.kind === 'ending') return null
  const chosen = end.kind === 'choice' || end.kind === 'stop'
  const tag: Tag = end.kind === 'jump' ? end.tag : { name: 'jump', attrs: end.kind === 'fall' && next ? [{ name: 'target', value: next.id }] : [] }
  const main = go.find((e) => (end.kind === 'jump' ? e.block === end.block : e.kind === 'next'))
  const rest = go.filter((e) => e !== main)
  if (chosen && !rest.length) return null
  const last = frameOf(scene, false).body.findLast((b) => b.type !== 'line' || partsText(b.parts).trim())
  const branch = last?.type === 'tags' && last.tags.some((t) => t.name === 'jump')
  return (
    <footer className="scene-foot">
      {!chosen && (
        <fieldset className="foot-next" disabled={readonly}>
          <Icon name={main ? 'right' : 'flag'} size={15} />
          <span>{branch ? '条件都不成立的话，' : '这一场演完，'}</span>
          <ScenePick value={tag} onPick={pick} empty="作品到此结束" />
          {main && <Button small tone="quiet" onClick={() => goTo(main.to!)}>打开这一场</Button>}
          {!main && end.kind !== 'jump' && (
            <input value={end.kind === 'ending' ? (attr(end.tag, 'name') ?? '') : ''} placeholder="给结局起个名，可以不写" aria-label="结局名" onChange={(e) => editDocs((d) => endName(d, at, e.target.value), `end:${at.scene}`)} />
          )}
          {values && <Button small tone="quiet" title="数值够了去另一场，不够就走这里选的去处" onClick={insertBranch}>按数值分路…</Button>}
        </fieldset>
      )}
      {rest.length > 0 && (
        <div className="foot-go">
          <span>{end.kind === 'choice' ? '玩家选完，' : '中途会去'}</span>
          {rest.map((e, i) => (
            <button key={i} type="button" onClick={() => goTo(e.to!)}>
              {e.kind === 'choice' && <em>{e.label || '（空选项）'}</em>}
              {getScene(docs, e.to!)?.title}
              <Icon name="right" size={13} />
            </button>
          ))}
        </div>
      )}
    </footer>
  )
}
