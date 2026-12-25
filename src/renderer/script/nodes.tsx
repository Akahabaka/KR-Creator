// 编辑器里的几种段落：台词、演出卡片、选项、注释、代码。
import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { attr, formatTag, makeChoice, makeCode, makeTags, parseBlocks, plainText, withAttr, type Block, type ChoiceItem, type Tag } from '../../core/ks.ts'
import { findEntry, tagText, tagTitle } from '../../core/tags.ts'
import { entryIcon, Icon } from '../icons.tsx'
import { useCtx, useStore } from '../store.ts'
import { Button } from '../ui.tsx'
import { CondRow, ScenePick, SetRow, TagForm } from './TagForm.tsx'

type Of<T extends Block['type']> = Extract<Block, { type: T }>
const EOL = '\r\n'

/** 刚插入的卡片直接打开表单。 */
let openNext: Block | null = null
export const openWhenShown = (b: Block) => (openNext = b)

const srcAttr = {
  src: {
    default: null,
    parseHTML: (el: HTMLElement) => parseBlocks(el.dataset.ks ?? '').blocks[0] ?? null,
    renderHTML: (a: Record<string, unknown>) => ({ 'data-ks': (a.src as Block | null)?.raw ?? '' }),
  },
}

export const Line = Node.create({
  name: 'line',
  group: 'block',
  content: '(text|fx)*',
  marks: '',
  addAttributes: () => ({
    speaker: { default: null, parseHTML: (el) => el.dataset.who || null, renderHTML: (a) => ({ 'data-who': a.speaker ?? '' }) },
    display: { default: null, parseHTML: (el) => el.dataset.as || null, renderHTML: (a) => (a.display ? { 'data-as': a.display } : {}) },
    src: { default: null, rendered: false },
  }),
  parseHTML: () => [{ tag: 'div.line', contentElement: '.say' }, { tag: 'p' }],
  renderHTML({ node, HTMLAttributes }) {
    const { speaker, display, src } = node.attrs as { speaker: string | null; display: string | null; src: Block | null }
    const who = speaker === null ? [''] : display ? [['small', {}, speaker], display] : [speaker || '（空名字）']
    return ['div', mergeAttributes(HTMLAttributes, { class: `line${speaker === null ? ' narration' : ''}${src?.lead ? ' gap' : ''}` }), ['span', { class: 'who', contenteditable: 'false' }, ...who], ['div', { class: 'say' }, 0]]
  },
})

export const Fx = Node.create({
  name: 'fx',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    tag: { default: null, parseHTML: (el) => JSON.parse(el.dataset.fx ?? 'null') as Tag, renderHTML: (a) => ({ 'data-fx': JSON.stringify(a.tag) }) },
    raw: { default: '', parseHTML: (el) => el.dataset.raw ?? '', renderHTML: (a) => ({ 'data-raw': a.raw as string }) },
  }),
  parseHTML: () => [{ tag: 'span.fx' }],
  renderHTML({ node, HTMLAttributes }) {
    const tag = node.attrs.tag as Tag
    const short: Record<string, string> = { r: '↵', l: '点击', ruby: `注 ${attr(tag, 'text') ?? ''}`, 正常字: '' }
    return ['span', mergeAttributes(HTMLAttributes, { class: `fx${tag.name === '正常字' ? ' end' : ''}`, title: node.attrs.raw as string }), short[tag.name] ?? tag.name]
  },
})

export const Note = Node.create({
  name: 'note',
  group: 'block',
  content: 'text*',
  marks: '',
  addAttributes: () => ({ src: { default: null, rendered: false } }),
  parseHTML: () => [{ tag: 'div.note' }],
  renderHTML: () => ['div', { class: 'note' }, 0],
})

const atom = (name: string, View: React.ComponentType<ReactNodeViewProps>) =>
  Node.create({
    name,
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => srcAttr,
    parseHTML: () => [{ tag: `div[data-kind=${name}]` }],
    renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-kind': name })],
    addNodeView: () =>
      ReactNodeViewRenderer(View, {
        // 表单里的点击和打字不归编辑器管
        stopEvent: ({ event }) => {
          const t = event.target as HTMLElement
          return !!t.closest?.('.pop, input, textarea, select, .choice') && !['dragstart', 'drop'].includes(event.type)
        },
      }),
  })

function CardView({ node, selected, updateAttributes, editor }: ReactNodeViewProps) {
  const ctx = useCtx()
  const src = node.attrs.src as Of<'tags'>
  // 打开的是第几个标签，-1 表示没打开
  const [open, setOpen] = useState(() => {
    if (openNext?.raw !== src.raw) return -1
    openNext = null
    return 0
  })
  useEffect(() => {
    if (!selected) setOpen(-1)
  }, [selected])
  const tag = src.tags[open]
  const close = () => {
    setOpen(-1)
    editor.commands.focus()
  }
  const pop = useRef<HTMLDivElement>(null)
  // 表单放在卡片右边，不挡住下面那句台词；右边放不下才放到下面
  const [side, setSide] = useState<React.CSSProperties>()
  useLayoutEffect(() => {
    const row = pop.current?.parentElement
    if (!row) return
    const edge = row.closest('.paper')!.getBoundingClientRect().right - 22
    // 一行有几张卡片时，尽量放到最后一张的右边
    const card = [row.children[src.tags.length - 1], row.children[open]].find((c) => c && edge - c.getBoundingClientRect().right >= 440) as HTMLElement | undefined
    setSide(card && { left: card.offsetLeft + card.offsetWidth + 10, top: 0, width: Math.min(540, edge - card.getBoundingClientRect().right) })
  }, [open, selected])
  useEffect(() => {
    if (!tag || !selected) return
    pop.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    // 刚插入时焦点还在正文里，Esc 也要能收起表单
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open], .popover')) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    addEventListener('keydown', key, true)
    return () => removeEventListener('keydown', key, true)
  }, [open, selected])
  return (
    <NodeViewWrapper className={`card-row${src.lead ? ' gap' : ''}`}>
      {src.tags.map((t, i) => {
        const e = findEntry(t, ctx)
        const text = tagText(t, ctx)
        const who = e?.id === 'char' ? ctx.project.characters.find((c) => c.name === t.name)?.color : undefined
        return (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            className={`card g-${e?.group ?? 'deep'}${open === i ? ' open' : ''}`}
            style={who ? ({ '--who': who } as React.CSSProperties) : undefined}
            title={formatTag(t)}
            onClick={() => {
              setOpen(open === i ? -1 : i)
              if (e) useStore.setState({ entry: e.id })
            }}
          >
            <Icon name={e ? entryIcon(e.id, e.group) : 'code'} size={15} />
            <b>{tagTitle(t, ctx)}</b>
            {text && <span>{text}</span>}
          </button>
        )
      })}
      {tag && selected && (
        <div
          className="pop"
          ref={pop}
          style={side}
          contentEditable={false}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              close()
            }
          }}
        >
          <TagForm tag={tag} onChange={(t) => updateAttributes({ src: makeTags(src.tags.with(open, t), eolOf(src), src.lead) })} />
          <Button icon="close" tone="quiet" small title="收起" onClick={close} />
        </div>
      )}
    </NodeViewWrapper>
  )
}
const eolOf = (b: Block) => /[\r\n]+$/.exec(b.raw)?.[0] ?? EOL

function ChoiceView({ node, updateAttributes }: ReactNodeViewProps) {
  const src = node.attrs.src as Of<'choice'>
  const [more, setMore] = useState(-1)
  const set = (items: ChoiceItem[]) => updateAttributes({ src: makeChoice(items, eolOf(src), src.lead, src.end) })
  const put = (i: number, tag: Tag) => set(src.items.with(i, { tag, raw: null }))
  return (
    <NodeViewWrapper className={`choice${src.lead ? ' gap' : ''}`} contentEditable={false}>
      <div className="choice-head">
        <Icon name="fork" size={15} />
        <b>选项</b>
        <span>玩家选完就去对应的场景</span>
      </div>
      {src.items.map((it, i) => {
        const text = attr(it.tag, 'text') ?? ''
        const exp = attr(it.tag, 'exp')
        const cond = attr(it.tag, 'eval')
        return (
          <div key={i} className="choice-item">
            <div>
              <input className="choice-text" value={text} placeholder={`选项 ${i + 1} 的文字`} onChange={(e) => put(i, withAttr(it.tag, 'text', plainText(e.target.value)))} />
              <Icon name="jump" size={16} />
              <ScenePick value={it.tag} title={text} onPick={(t) => put(i, t)} />
              <Button small icon="heart" tone="quiet" active={more === i || !!exp || !!cond} title="选了以后改数值、出现条件" onClick={() => setMore(more === i ? -1 : i)} />
              <Button small icon="trash" tone="quiet" title="删掉这个选项" disabled={src.items.length < 2} onClick={() => set(src.items.toSpliced(i, 1))} />
            </div>
            {(more === i || exp || cond) && (
              <div className="choice-more">
                {more === i || exp ? <SetRow label="选了以后" exp={exp ?? ''} onChange={(v) => put(i, withAttr(it.tag, 'exp', v || undefined))} /> : null}
                {more === i || cond ? <CondRow label="出现条件" optional exp={cond} onChange={(v) => put(i, withAttr(it.tag, 'eval', v))} /> : null}
              </div>
            )}
          </div>
        )
      })}
      <Button small icon="plus" tone="quiet" onClick={() => set([...src.items, { tag: { name: 'seladd', attrs: [{ name: 'text', value: '' }] }, raw: null }])}>
        加一个选项
      </Button>
    </NodeViewWrapper>
  )
}

function CodeView({ node, updateAttributes }: ReactNodeViewProps) {
  const src = node.attrs.src as Of<'code'>
  const body = src.raw.replace(/[\r\n]+$/, '')
  const [text, setText] = useState(body)
  useEffect(() => setText(body), [body])
  return (
    <NodeViewWrapper className={`code${src.lead ? ' gap' : ''}`} contentEditable={false}>
      <div className="code-head">
        <Icon name="code" size={15} />
        <b>{src.reason}</b>
        <span>原样保留，不会被软件改动</span>
      </div>
      <textarea value={text} rows={Math.min(14, text.split('\n').length)} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={() => text !== body && updateAttributes({ src: text.trim() ? makeCode(text, eolOf(src), src.lead) : src })} />
    </NodeViewWrapper>
  )
}

export const Card = atom('card', CardView)
export const Choice = atom('choice', ChoiceView)
export const Code = atom('code', CodeView)
