// 节点图的自动排版：从开头起按“第几步能走到”分列，同一列里尽量跟着来路排。
import type { Edge, SceneRef } from './graph.ts'

export interface Point {
  x: number
  y: number
}
export const nodeKey = (r: SceneRef) => `${r.file}${r.scene}`
export const COLUMN = 390
const GAP = 36

/** heights 是每个节点的高度；返回左上角坐标。 */
export function autoLayout(nodes: SceneRef[], edges: Edge[], heights: Map<string, number>): Map<string, Point> {
  const keys = nodes.map(nodeKey)
  const known = new Set(keys)
  const out = new Map<string, string[]>(keys.map((k) => [k, []]))
  for (const e of edges) {
    if (!e.to) continue
    const [a, b] = [nodeKey(e.from), nodeKey(e.to)]
    if (a !== b && known.has(a) && known.has(b) && !out.get(a)!.includes(b)) out.get(a)!.push(b)
  }
  // 去掉回头的连线，再取最长路径作为列号，箭头就都朝右
  const state = new Map<string, 1 | 2>()
  const order: string[] = []
  const forward = new Map<string, string[]>(keys.map((k) => [k, []]))
  const visit = (k: string) => {
    state.set(k, 1)
    for (const n of out.get(k)!) {
      if (state.get(n) === 1) continue
      forward.get(k)!.push(n)
      if (!state.has(n)) visit(n)
    }
    state.set(k, 2)
    order.unshift(k)
  }
  const groups: string[][] = []
  for (const k of keys) {
    if (state.has(k)) continue
    order.length = 0
    visit(k)
    groups.push([...order])
  }
  const col = new Map<string, number>()
  const all = groups.toReversed().flat()
  for (const k of all) if (!col.has(k)) col.set(k, 0)
  // 按拓扑序松弛几遍即可稳定（没有回头边，最多走节点数遍）
  for (let pass = 0, moved = true; moved && pass < keys.length; pass++) {
    moved = false
    for (const k of all)
      for (const n of forward.get(k)!)
        if (col.get(n)! < col.get(k)! + 1) {
          col.set(n, col.get(k)! + 1)
          moved = true
        }
  }
  const columns: string[][] = []
  for (const k of keys) (columns[col.get(k)!] ??= []).push(k)
  const height = (k: string) => heights.get(k) ?? 120
  const y = new Map<string, number>()
  const parents = new Map<string, string[]>(keys.map((k) => [k, []]))
  for (const [k, list] of forward) for (const n of list) parents.get(n)!.push(k)
  const rank = new Map<string, number>()
  columns.forEach((list, c) => {
    const wish = (k: string) => {
      const ps = parents.get(k)!.filter((p) => col.get(p)! < c)
      if (!ps.length) return keys.indexOf(k) * 1000
      return ps.reduce((n, p) => n + rank.get(p)! + forward.get(p)!.indexOf(k) / 100, 0) / ps.length
    }
    const sorted = c ? list.map((k) => [wish(k), k] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]) : list
    sorted.forEach((k, i) => rank.set(k, i))
    columns[c] = sorted
  })
  const tall = Math.max(...columns.map((l) => l.reduce((n, k) => n + height(k) + GAP, -GAP)), 0)
  for (const list of columns) {
    let at = (tall - list.reduce((n, k) => n + height(k) + GAP, -GAP)) / 2
    for (const k of list) {
      y.set(k, at)
      at += height(k) + GAP
    }
  }
  return new Map(keys.map((k) => [k, { x: col.get(k)! * COLUMN, y: Math.round(y.get(k)!) }]))
}
