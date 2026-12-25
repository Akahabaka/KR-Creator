// 界面和主进程之间的约定。
import type { Encoding } from './ks.ts'
import type { PlayRequest } from './preview.ts'
import type { Character, Face, Project } from './project.ts'

export interface Sounds {
  bgm: string[]
  se: string[]
  voice: string[]
}
export interface OpenedChapter {
  text: string
  encoding: Encoding
  /** 编码不能还原的文件只读。 */
  readonly: boolean
}
export interface Opened {
  dir: string
  project: Project
  files: Record<string, OpenedChapter>
  layout: Record<string, { x: number; y: number }>
  sounds: Sounds
  /** 用户在 custom_macro.ks 里自己定义的指令名。 */
  macros: string[]
  /** 这次打开才收进来的章节：在别的编辑器里加的剧本文件。 */
  added: string[]
  /** 打开时补救了什么，要告诉用户：缺的剧本、坏掉的设定、找不到的原图。 */
  notes: string[]
  /** 在这台电脑上新建的，或者用户说过信得过。别人的作品第一次播放前要先问。 */
  trusted: boolean
  /** 这一份软件带着现成角色的立绘。 */
  sample: boolean
}
export type SoundKind = keyof Sounds
/** 交给浏览器内核做的编辑动作，对有焦点的输入框或稿纸生效。 */
export const EDITS = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll'] as const
export type Edit = (typeof EDITS)[number]

export interface Recent {
  dir: string
  title: string
  at: number
}
export type PreviewState = 'off' | 'starting' | 'on'
export interface Playing {
  file: string
  scene: string
  index: number
}
export interface ExportResult {
  /** 打包后试着启动过，没有报错。 */
  checked: boolean
  folder: string
  /** 太大没法打包时是空的。 */
  zip: string
  bytes: number
}

export interface SourceResult {
  folder: string
  /** 这台电脑上装了 VS Code。 */
  code: boolean
}

export interface Api {
  version(): Promise<string>
  /** 打开许可说明。 */
  openLicenses(): Promise<void>
  /** 窗口标题栏和底色跟着界面的明暗走。 */
  setLook(look: 'system' | 'light' | 'dark'): Promise<void>
  /** 整个界面放大（1）、缩小（-1）一档，或恢复原大小（0）。返回现在的倍数。 */
  zoom(step: 1 | -1 | 0): Promise<number>
  /** 进入或退出全屏。 */
  fullScreen(): Promise<void>
  edit(what: Edit): Promise<void>
  recent(): Promise<Recent[]>
  /** 界面出了错，重新载入，回到现在的作品。 */
  restart(): Promise<void>
  /** 界面刚才出错重启的话，返回当时开着的作品；只回答一次，平时是空的。 */
  recover(): Promise<string>
  forget(dir: string): Promise<void>
  defaultParent(): Promise<string>
  pickFolder(title: string, from?: string): Promise<string | null>
  create(parent: string, title: string): Promise<Opened>
  /** 看看这个文件夹能不能打开，不能就报原因。 */
  check(dir: string): Promise<void>
  open(dir: string): Promise<Opened>
  /** 用户说这部作品信得过，可以运行。 */
  trust(): Promise<void>
  close(): Promise<void>
  /** 返回 false 表示文件在外面被改过，没有保存。 */
  saveChapter(file: string, text: string, encoding: Encoding, force?: boolean): Promise<boolean>
  removeChapter(file: string): Promise<void>
  saveProject(p: Project): Promise<void>
  saveLayout(layout: Opened['layout']): Promise<void>
  /** 在外面被改过的剧本。 */
  changedOutside(): Promise<Record<string, OpenedChapter>>
  /** 收下一张图，返回它在 originals/ 里的文件名。不给来源就弹出选择框，用户取消返回 null。 */
  importImage(source?: string): Promise<string | null>
  /** 现成角色栞的立绘，已放进作品。 */
  sampleFaces(): Promise<Face[]>
  importSounds(kind: SoundKind, sources?: string[]): Promise<Sounds>
  removeSound(kind: SoundKind, name: string): Promise<Sounds>
  renderCharacter(p: Project, c: Character): Promise<void>
  renderBackground(p: Project, id: string): Promise<void>
  renderPicture(p: Project, name: string): Promise<void>
  removeImages(prefix: string): Promise<void>
  removePicture(name: string): Promise<void>
  applyTheme(p: Project, scope: 'title' | 'all'): Promise<void>
  play(req: PlayRequest | { files: Record<string, string>; title: true }): Promise<void>
  stopPreview(): Promise<void>
  setPreviewOnTop(on: boolean): Promise<void>
  readDraft(source?: string): Promise<{ name: string; text: string } | null>
  exportGame(p: Project): Promise<ExportResult>
  /** 导出能在 IDE 里继续写的整个工程。 */
  exportSource(p: Project): Promise<SourceResult>
  /** 用 VS Code 打开刚导出的工程。 */
  openInCode(folder: string): Promise<void>
  /** 在文件夹里显示：作品里的文件，或最近列表里的作品。 */
  reveal(path: string): Promise<void>
  revealSound(kind: SoundKind, name: string): Promise<void>
  openWorkFile(rel: string): Promise<void>
}
export interface Events {
  preview: { state: PreviewState; error?: string }
  playing: Playing | null
  engineError: string
  progress: { job: 'images' | 'export'; text: string } | null
  /** 主进程要关窗，请界面把没存的先存好。 */
  closing: null
}
export interface Bridge {
  call<K extends keyof Api>(name: K, ...args: Parameters<Api[K]>): ReturnType<Api[K]>
  on<K extends keyof Events>(name: K, fn: (data: Events[K]) => void): () => void
  pathOf(file: File): string
  /** 回应“要关窗口了”：busy 正在存或在等用户决定，stay 先不关，go 可以关了。 */
  ready(state: 'busy' | 'stay' | 'go'): void
}
