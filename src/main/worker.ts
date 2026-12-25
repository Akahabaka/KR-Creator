// 图片活放在单独的线程里做，免得界面卡住。一次做一件，按先后排队。
import { parentPort, workerData } from 'node:worker_threads'
import type { Character, Project } from '../core/project.ts'
import { setFonts } from './imaging.ts'
import * as project from './project.ts'
import { applyTheme } from './theme.ts'
import { renderIcon } from './icon.ts'

const { template, fonts } = workerData as { template: string; fonts: string }
setFonts(fonts)

const jobs = {
  createProject: (dir: string, title: string) => project.createProject(dir, title, template),
  keepOriginal: (dir: string, source: string, png?: Uint8Array) => project.keepOriginal(dir, source, png),
  sampleFaces: (dir: string) => project.sampleFaces(dir, template),
  upgrade: (dir: string, p: Project) => project.upgrade(dir, p, template),
  repair: (dir: string, p: Project) => project.repair(dir, p, template),
  renderCharacter: (dir: string, p: Project, c: Character) => project.renderCharacter(dir, p, c, template),
  renderBackground: (dir: string, p: Project, id: string) => {
    const b = p.backgrounds.find((x) => x.id === id)
    if (b) project.renderBackground(dir, p, b, template)
  },
  renderPicture: (dir: string, p: Project, name: string) => project.renderPicture(dir, p, name, p.pictures.find((x) => x.name === name)?.original, template),
  removeImages: (dir: string, prefix: string) => project.removeImages(dir, prefix),
  removePicture: (dir: string, name: string) => project.removePicture(dir, name),
  applyTheme: (dir: string, p: Project, titleOnly: boolean) => (titleOnly ? applyTheme(p, template, `${dir}/data`, true) : project.renderAll(dir, p, template)),
  renderIcon: (dir: string, p: Project) => renderIcon(dir, p),
}
export type Jobs = typeof jobs

parentPort!.on('message', ({ id, name, args }: { id: number; name: keyof Jobs; args: unknown[] }) => {
  try {
    parentPort!.postMessage({ id, value: (jobs[name] as (...a: unknown[]) => unknown)(...args) })
  } catch (e) {
    parentPort!.postMessage({ id, error: project.plainFileError(e) })
  }
})
