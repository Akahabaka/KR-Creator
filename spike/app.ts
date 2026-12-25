// 用 playwright 驱动真实的 Electron 窗口。
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { _electron, type ElectronApplication, type Page } from 'playwright-core'
import { drawSvg, writePng } from '../src/main/imaging.ts'

const root = resolve(import.meta.dirname, '..')
export const work = join(root, 'spike/.work')
export const shots = join(work, 'shots')

/** 一张当立绘用的图：四周透明，中间一个方块。 */
export const roleImage = (file: string) => writeFileSync(file, writePng(drawSvg('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1280"><rect x="240" y="20" width="352" height="1240" fill="#5a7ca8"/></svg>')))

export async function launch(o: { fresh?: boolean; size?: [number, number]; copy?: string; exe?: string } = {}): Promise<{ app: ElectronApplication; page: Page; logs: string[]; shot: (name: string) => Promise<void>; works: string }> {
  // 几个检查一起跑时各用各的文件夹：KRC_SLOT=2 node spike/…
  const slot = process.env.KRC_SLOT ?? ''
  const data = join(work, `userdata${slot}`)
  const works = join(work, `试用作品${slot}`)
  if (o.fresh) {
    rmSync(data, { recursive: true, force: true })
    rmSync(works, { recursive: true, force: true })
    mkdirSync(data, { recursive: true })
    mkdirSync(works, { recursive: true })
    const at = join(works, '样例')
    if (o.copy) cpSync(join(work, o.copy), at, { recursive: true })
    writeFileSync(join(data, 'settings.json'), JSON.stringify({ recent: o.copy ? [{ dir: at, title: '样例', at: Date.now() }] : [], parent: works, window: { x: 60, y: 60, width: o.size?.[0] ?? 1440, height: o.size?.[1] ?? 900, max: false } }))
  }
  mkdirSync(shots, { recursive: true })
  const env = { ...process.env, KRC_USERDATA: data, KRC_MUTE: '1' } as Record<string, string>
  delete env.ELECTRON_RUN_AS_NODE
  const app = await _electron.launch({ executablePath: o.exe ?? (createRequire(import.meta.url)('electron') as unknown as string), args: o.exe ? [] : [root], cwd: root, env })
  const logs: string[] = []
  app.process().stderr?.on('data', (b) => logs.push(`[main] ${String(b).trim()}`))
  app.process().stdout?.on('data', (b) => logs.push(`[main] ${String(b).trim()}`))
  const page = await app.firstWindow()
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`[${m.type()}] ${m.text()}`))
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.stack ?? e.message}`))
  await page.waitForLoadState('domcontentloaded')
  const shot = async (name: string) => void (await page.screenshot({ path: join(shots, `app-${name}.png`), caret: 'initial' }))
  return { app, page, logs, shot, works }
}
