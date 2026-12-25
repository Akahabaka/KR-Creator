// 把界面主题画进作品：自绘的图直接输出，其余界面图按配色表换色。
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { skin, type OriginalArt } from '../core/art.ts'
import { layout } from '../core/box.ts'
import { newProject, type Project } from '../core/project.ts'
import { cover, drawSvg, fade, hex, imageSize, ramp, readImage, readPng, recolor, stretchRows, toHex, writePng } from './imaging.ts'

/** 保留原色的图。 */
const KEEP = /^(memoryframe|letterbox|messagewindow_memory|namebox_memory|eyecatch|color_wheel)/

/** 由作品设定生成或归用户所有的文件，不能用模板覆盖。 */
const OWN = new Set(['envinit.tjs', 'envbase.tjs', 'Config.tjs', 'krc_settings.tjs', 'custom.tjs', 'custom_world.tjs'])

const dataUrl = (file: string) => `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,${readFileSync(file).toString('base64')}`
const cached = new Map<string, OriginalArt & { evening?: string; event?: string }>()
/** 占位用的栞、教室和 CG，放在模板旁边的 art/ 里。公开的版本不带，那里就是空的。 */
export function originalArt(template: string) {
  const at = join(template, '../art')
  const one = (f: string) => (existsSync(join(at, f)) ? dataUrl(join(at, f)) : undefined)
  const art = cached.get(at) ?? {
    background: one('background-day.jpg'),
    evening: one('background-eve.jpg'),
    event: one('event.jpg'),
    roles: ['shiori-sailor.png', 'shiori-winter.png'].flatMap((f) => one(f) ?? []),
  }
  cached.set(at, art)
  return art
}

let sizeCache: Record<string, [number, number]> | null = null
/** 模板里每张界面图的大小，自绘时照着画。 */
const uiSizes = (template: string) =>
  (sizeCache ??= Object.fromEntries(
    ['image', 'system'].flatMap((d) =>
      readdirSync(join(template, d))
        .filter((f) => f.endsWith('.png'))
        .map((f) => {
          const { width, height } = imageSize(readFileSync(join(template, d, f)))
          return [f.slice(0, -4), [width, height] as [number, number]]
        }),
    ),
  ))

/** 默认外观除了标题画面都事先画好（scripts/build-template.ts），放在模板旁边的 look/ 里，新建作品不用等着画。 */
function readyLook(p: Project, template: string): string | null {
  const [a, b] = [p.theme, newProject('').theme]
  const at = join(template, '../look')
  return a.id === b.id && a.accent.toLowerCase() === b.accent && a.windowOpacity === b.windowOpacity && existsSync(at) ? at : null
}

/** 只改和标题有关的图时传 titleOnly，快得多。 */
export function applyTheme(p: Project, template: string, data: string, titleOnly = false) {
  let art: string | null = null
  if (p.theme.titlePicture) {
    const bg = p.backgrounds.find((b) => b.name === p.theme.titlePicture)
    const file = join(data, bg ? `bgimage/${bg.id}_day.png` : `evimage/${p.theme.titlePicture}.png`)
    if (existsSync(file)) art = `data:image/png;base64,${writePng(cover(readImage(file), 1920, 1080)).toString('base64')}`
  }
  const s = skin(p.theme, p.title, art, originalArt(template), uiSizes(template))
  const image = join(data, 'image')
  mkdirSync(image, { recursive: true })
  const ready = readyLook(p, template)
  for (const [name, svg] of Object.entries(s.svgs)) {
    if ((titleOnly || ready) && name !== 'title') continue
    writeFileSync(join(existsSync(join(template, 'system', `${name}.png`)) ? join(data, 'system') : image, `${name}.png`), writePng(drawSvg(svg)))
  }
  if (titleOnly) return
  if (ready) return cpSync(ready, data, { recursive: true })
  const plain = s.stops && ramp(s.stops)
  const panel = s.panel && ramp(s.panel)
  for (const dir of ['image', 'system']) {
    const from = join(template, dir)
    for (const f of readdirSync(from)) {
      if (!f.endsWith('.png') || f.slice(0, -4) in s.svgs || KEEP.test(f)) continue
      const map = /^(?!sl_win).*_base\.png$|^dialog_panel/.test(f) ? panel : plain
      if (!map) copyFileSync(join(from, f), join(data, dir, f))
      else writeFileSync(join(data, dir, f), writePng(recolor(readPng(readFileSync(join(from, f))), map)))
    }
  }
  if (p.theme.id === 'kagex' && p.theme.windowOpacity < 100) {
    const f = join(image, 'messagewindow.png')
    writeFileSync(f, writePng(fade(readPng(readFileSync(f)), p.theme.windowOpacity / 100)))
  }
  // 铺满全屏的对话框：把下方对话框的中段拉长，边框和圆角不变形
  for (const n of ['messagewindow', 'messagewindow_memory'])
    if (!s.svgs[`${n}_full`]) {
      const own = join(image, `${n}.png`)
      const b = readPng(readFileSync(existsSync(own) ? own : join(template, 'image', `${n}.png`)))
      writeFileSync(join(image, `${n}_full.png`), writePng(stretchRows(b, layout(p.theme.id).full.height)))
    }
  // 代码里写死的界面颜色：只换示例的紫色系
  for (const dir of ['main', 'system']) {
    for (const f of readdirSync(join(template, dir))) {
      if (!/\.(tjs|ks)$/.test(f) || OWN.has(f)) continue
      const src = readFileSync(join(template, dir, f), 'utf8')
      const out = s.code ? s.code(f, src) : !plain ? src : src.replace(/0x([0-9a-f]{2})?([0-9a-f]{6})\b/gi, (all, alpha = '', c: string) => {
        const [r, g, b] = hex('#' + c)
        if (b < Math.max(r, g) + 8 || r < g || c.toLowerCase() === '0000ff') return all
        return `0x${alpha}${toHex(plain(r, g, b)).slice(1)}`
      })
      const file = join(data, dir, f)
      if (!existsSync(file) || readFileSync(file, 'utf8') !== out) writeFileSync(file, out)
    }
  }
}
