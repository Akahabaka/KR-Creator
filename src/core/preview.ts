// 把“从这一段开始播”换算成引擎能执行的跳转，以及反向换算。
import { blockAt, previewText, textIndex } from './flow.ts'
import { printKs, type KsDoc } from './ks.ts'
import { runnable } from './stage.ts'

export interface PlayRequest {
  files: Record<string, string>
  file: string
  scene: string
  index: number
}

/** start 是第一章的文件名：播到它才补清空画面，别的章节和从头玩时一样，照作者写的接上。 */
export function playRequest(docs: Map<string, KsDoc>, file: string, sceneId: string, block: number, start?: string): PlayRequest {
  const doc = docs.get(file)!
  const scene = doc.scenes.find((s) => s.id === sceneId)!
  const files = Object.fromEntries([...docs].map(([f, d]) => [f, f === file ? previewText(f, d, sceneId, block) : printKs(runnable(d, f === start))]))
  return { files, file, scene: sceneId, index: textIndex(scene, block) }
}

/** 从头玩：只有第一章要保证先清空画面，别的章节照作者写的接上。 */
export const wholeStory = (docs: Map<string, KsDoc>, start: string): Record<string, string> => Object.fromEntries([...docs].map(([f, d]) => [f, printKs(runnable(d, f === start))]))

export function locate(docs: Map<string, KsDoc>, file: string, sceneId: string, index: number): { file: string; scene: string; block: number } | null {
  const scene = docs.get(file)?.scenes.find((s) => s.id === sceneId)
  const block = scene ? blockAt(scene, index) : -1
  return scene && block >= 0 ? { file, scene: scene.id, block } : null
}
