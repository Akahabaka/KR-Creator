// 编辑器的外观层：文字效果的样子、条件缩进、正在播放和有问题的行。不影响内容。
import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { matchesIn } from '../../core/find.ts'
import { attr, type Block, type Tag } from '../../core/ks.ts'

export const STYLED: Record<string, string> = { 大字: 'big', 小字: 'small', 红字: 'red', 金字: 'gold', 抖字: 'shake', 波浪字: 'wave', 心跳字: 'pulse', 彩虹字: 'rainbow', 慢慢说: 'slow', 飞快说: 'fast', 浮现字: 'rise', 掉落字: 'drop' }

export const outside = { /** 这个文件只能查看，稿纸上的内容不许动。 */ locked: false, playing: -1, cursor: -1, problems: new Map<number, string>(), /** 正在找的字；row、item、from 是当前这一处。 */ find: null as { q: string; row: number; item: number; from: number } | null }
export const looksKey = new PluginKey('looks')

function inlineLooks(line: Node, pos: number, out: Decoration[]) {
  const on = new Set<string>()
  line.forEach((c, offset) => {
    const at = pos + 1 + offset
    if (c.isText) {
      if (on.size) out.push(Decoration.inline(at, at + c.nodeSize, { class: [...on].map((x) => `t-${x}`).join(' ') }))
      return
    }
    const name = (c.attrs.tag as Tag).name
    if (name === '正常字') on.clear()
    else if (STYLED[name]) on.add(STYLED[name])
  })
}

/** 一句话里第 from 到 to 个字在哪几段，跳过夹在中间的效果。 */
function spans(line: Node, from: number, to: number): [number, number][] {
  const out: [number, number][] = []
  let n = 0
  line.forEach((c, offset) => {
    if (!c.isText) return
    const [a, b] = [Math.max(from, n), Math.min(to, n + c.nodeSize)]
    if (a < b) out.push([offset + a - n, offset + b - n])
    n += c.nodeSize
  })
  return out
}
function found(node: Node, pos: number, i: number, cls: string[], out: Decoration[]) {
  const f = outside.find
  if (!f) return
  if (node.type.name === 'line') {
    for (const [a, b] of matchesIn(node.textContent, f.q)) for (const [x, y] of spans(node, a, b)) out.push(Decoration.inline(pos + 1 + x, pos + 1 + y, { class: f.row === i && f.from === a ? 'found now' : 'found' }))
  } else if (node.type.name === 'choice') {
    // 选项的字在输入框里，标不了单个字，就标出整张卡
    const { items } = node.attrs.src as Extract<Block, { type: 'choice' }>
    if (items.some((x) => matchesIn(attr(x.tag, 'text') ?? '', f.q).length)) cls.push(f.row === i ? 'found now' : 'found')
  }
}

function build(state: EditorState): DecorationSet {
  const out: Decoration[] = []
  let depth = 0
  const { $from, empty } = state.selection
  state.doc.forEach((node, pos, i) => {
    const cls: string[] = []
    const tags = node.type.name === 'card' ? (node.attrs.src as Extract<Block, { type: 'tags' }>).tags : []
    const names = tags.map((t) => t.name)
    if (names.some((n) => ['else', 'elsif', 'endif'].includes(n))) depth = Math.max(0, depth - 1)
    if (depth) cls.push(`in in-${Math.min(depth, 3)}`)
    if (names.some((n) => ['if', 'else', 'elsif'].includes(n))) depth++
    if (names.includes('if') && names.includes('endif')) depth = Math.max(0, depth - 1)
    if (outside.playing === i) cls.push('playing')
    if (outside.cursor === i) cls.push('here')
    const bad = outside.problems.get(i)
    if (bad) cls.push('bad-row')
    found(node, pos, i, cls, out)
    if (node.type.name === 'line') {
      if (empty && $from.depth && $from.index(0) === i) {
        cls.push('current')
        if (!node.content.size) cls.push('hint')
      }
      // 整张纸还空着时，没点进去也看得到从哪开始
      if (!node.content.size && state.doc.childCount === 1) cls.push('hint', 'first')
      inlineLooks(node, pos, out)
    }
    if (cls.length) out.push(Decoration.node(pos, pos + node.nodeSize, { class: cls.join(' '), ...(bad ? { title: bad } : {}) }))
  })
  return DecorationSet.create(state.doc, out)
}

export const Looks = Extension.create({
  name: 'looks',
  addProseMirrorPlugins: () => [
    new Plugin({
      key: looksKey,
      filterTransaction: (tr) => !outside.locked || !tr.docChanged || !!tr.getMeta('sync'),
      state: { init: (_, s) => build(s), apply: (tr, old, _, s) => (tr.docChanged || tr.selectionSet || tr.getMeta(looksKey) ? build(s) : old) },
      props: { decorations: (s) => looksKey.getState(s) as DecorationSet },
    }),
  ],
})
