// 剪贴板：从外面粘贴进来的文字按稿子的习惯认说话人；复制出去的是源码文字。
import { Fragment, Slice, type Node, type Schema } from '@tiptap/pm/model'
import { formatParts, makeLine, parseBlocks, readParts, type Block } from '../../core/ks.ts'
import { applyTo, pasteOf } from '../../core/import-text.ts'
import { useStore } from '../store.ts'
import { fromDoc, nodeOf, partsOf } from './convert.ts'

/** 【栞】单独占一行时，下一行是这个人说的话。 */
const joinNames = (blocks: Block[]): Block[] =>
  blocks.flatMap((b, i): Block[] => {
    const alone = (x?: Block) => x?.type === 'line' && x.speaker !== null && !x.parts.length
    const [prev, next] = [blocks[i - 1], blocks[i + 1]]
    const told = (x?: Block) => x?.type === 'line' && x.speaker === null
    if (alone(b) && told(next)) return []
    return prev?.type === 'line' && alone(prev) && b.type === 'line' && told(b) ? [makeLine(prev.speaker, prev.display, b.parts, '\r\n', prev.lead)] : [b]
  })

export function sliceOfText(text: string, schema: Schema): Slice {
  const clean = text.replace(/\r\n|\r/g, '\n').replace(/\n+$/, '')
  if (!clean.includes('\n')) {
    const parts = readParts(clean)
    const line = makeLine(null, null, parts ?? [{ text: clean }], '\n')
    return new Slice(schema.nodeFromJSON(nodeOf(line)).content, 0, 0)
  }
  let blocks: Block[]
  if (/^\s*(?:\[[^[\]\n]+\]|【[^】\n]+】|@\w|\*\w)/m.test(clean)) blocks = joinNames(parseBlocks(clean.replace(/\n/g, '\r\n') + '\r\n').blocks)
  else {
    const d = pasteOf(clean)
    const known = new Set(useStore.getState().project.characters.map((c) => c.name))
    const keep = new Set(d.speakers.filter((s) => known.has(s.name) || s.count > 1).map((s) => s.name))
    blocks = applyTo(d.lines, keep).map((l) => makeLine(l.speaker, null, [{ text: l.text }], '\r\n'))
  }
  return new Slice(Fragment.from(blocks.map((b) => schema.nodeFromJSON(nodeOf(b)))), 0, 0)
}

export function textOfSlice(slice: Slice, schema: Schema): string {
  const only = slice.content.childCount === 1 ? slice.content.firstChild! : null
  if (only?.type.name === 'line' && slice.openStart) return formatParts(partsOf(only), false)
  if (!slice.content.firstChild?.isBlock) return formatParts(partsOf({ forEach: (f: (n: Node) => void) => slice.content.forEach((n) => f(n)) } as Node), false)
  return fromDoc(schema.nodes.doc.create(null, slice.content), '\r\n').blocks.map((b) => b.raw).join('')
}
