// 游戏图标：用户给了图就裁成方形，没给就用作品名的第一个字。
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Project } from '../core/project.ts'
import { cover, drawSvg, readImage, writePng } from './imaging.ts'
import { inside, writeSafe } from './project.ts'

export function renderIcon(dir: string, p: Project): string {
  const file = join(dir, '.krc/icon.png')
  mkdirSync(join(dir, '.krc'), { recursive: true })
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const first = [...p.title.trim()][0] ?? 'K'
  const image = p.icon
    ? cover(readImage(inside(dir, 'originals', p.icon)), 512, 512)
    : drawSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect x="52" y="52" width="436" height="436" rx="84" fill="#010062"/><rect x="24" y="24" width="436" height="436" rx="84" fill="${p.theme.accent}" stroke="#fff" stroke-width="20"/>
<text x="242" y="346" text-anchor="middle" font-family="Noto Sans SC Black" font-weight="900" font-size="290" fill="#fff">${esc(first)}</text></svg>`)
  writeSafe(file, writePng(image))
  return file
}
