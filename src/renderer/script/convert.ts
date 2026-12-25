// 剧本段落 ↔ 编辑器文档。没动过的段落带着原来的数据走一圈，原文一字不差。
import type { JSONContent } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { makeLine, makeNote, updateLine, type Block, type Part, type Tag } from '../../core/ks.ts'

const inline = (parts: Part[]): JSONContent[] => parts.filter((p) => !('text' in p) || p.text !== '').map((p) => ('text' in p ? { type: 'text', text: p.text } : { type: 'fx', attrs: { tag: p.tag, raw: p.raw } }))

export function nodeOf(b: Block): JSONContent {
  if (b.type === 'line') return { type: 'line', attrs: { speaker: b.speaker, display: b.display, src: b }, content: inline(b.parts) }
  if (b.type === 'note') return { type: 'note', attrs: { src: b }, content: b.text ? [{ type: 'text', text: b.text }] : [] }
  return { type: b.type === 'tags' ? 'card' : b.type, attrs: { src: b } }
}
export const emptyLine = (speaker: string | null = null): JSONContent => ({ type: 'line', attrs: { speaker, display: null, src: null } })
export const toDoc = (blocks: Block[]): JSONContent => ({ type: 'doc', content: blocks.length ? blocks.map(nodeOf) : [emptyLine()] })

export const partsOf = (node: Node): Part[] => {
  const out: Part[] = []
  node.forEach((c) => {
    if (c.isText) out.push({ text: c.text! })
    else out.push({ tag: c.attrs.tag as Tag, raw: c.attrs.raw as string })
  })
  return out
}

/** index[i] 是编辑器第 i 行对应第几段；空行不成段，记为 -1，写进下一段前面的空行。 */
export function fromDoc(doc: Node, eol: string): { blocks: Block[]; index: number[] } {
  const blocks: Block[] = []
  const index: number[] = []
  let gap = ''
  const push = (b: Block) => {
    index.push(blocks.length)
    blocks.push(gap ? { ...b, lead: gap + b.lead } : b)
    gap = ''
  }
  doc.forEach((node) => {
    const src = node.attrs.src as Block | null
    if (node.type.name === 'line') {
      const parts = partsOf(node)
      const { speaker, display } = node.attrs as { speaker: string | null; display: string | null }
      if (speaker === null && !parts.length) {
        index.push(-1)
        gap += eol
      } else push(src?.type === 'line' ? updateLine(src, speaker, display, parts, eol) : makeLine(speaker, display, parts, eol))
    } else if (node.type.name === 'note') {
      const text = node.textContent
      push(src?.type === 'note' && src.text === text ? src : makeNote(text, eol, src?.lead))
    } else push(src!)
  })
  return { blocks, index }
}
