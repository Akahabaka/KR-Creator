// 导出的游戏第一次打开时，窗口在不在屏幕里：照不同大小的屏幕各试一次（本机的屏幕参数在模板副本里改掉）。用法：node spike/try-window.ts
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createProject } from '../src/main/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { Engine } from '../src/main/engine.ts'

const root = resolve(import.meta.dirname, '..')
setFonts(join(root, 'resources/fonts'))
const base = join(root, 'spike/.work/窗口')
rmSync(base, { recursive: true, force: true })
createProject(join(base, '原样'), '窗口', join(root, 'resources/template'))
let bad = 0
/** 名字、屏幕宽高、任务栏高、应该是第几档大小 */
const SCREENS = [
  ['本机', 0, 0, 0, 100],
  ['1920x1080', 1920, 1080, 48, 75],
  ['1920x1200 放大 125%', 1920, 1200, 60, 75],
  ['1366x768', 1366, 768, 48, 50],
] as const
const patch = (f: string, a: string | RegExp, b: string) => {
  const s = readFileSync(f, 'utf8')
  const t = s.replaceAll(a, b)
  if (s === t) throw new Error(`${f} 里没找到 ${a}`)
  writeFileSync(f, t)
}
await Promise.all(
  SCREENS.map(async ([name, w, h, bar, size], i) => {
    const dir = join(base, `屏幕${i}`)
    cpSync(join(base, '原样'), dir, { recursive: true })
    if (w) {
      patch(join(dir, 'data/system/MainWindow.tjs'), /\t\t\t\/\/ Zoom state correction/g, `screen.w = ${w}; screen.h = ${h}; desktop.x = 0; desktop.y = 0; desktop.w = ${w}; desktop.h = ${h - bar};\n$&`)
      patch(join(dir, 'data/main/krc.tjs'), 'System.desktopWidth', String(w))
      patch(join(dir, 'data/main/krc.tjs'), 'System.desktopHeight', String(h - bar))
    }
    // 同一个引擎程序同时只能开一个，前三个用副本
    const copy = join(root, `spike/.work/engine${i + 1}/krkrz.exe`)
    const eng = new Engine({ exe: existsSync(copy) ? copy : join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true })
    const box = async () => (await eng.tjs('return [ kag.left, kag.top, kag.width, kag.height, kag.fullScreened ? 1 : 0, kag.innerWidth ].join(",");')).split(',').map(Number)
    try {
      await eng.ready()
      await new Promise((r) => setTimeout(r, 2500))
      const first = await box()
      if (first[4]) {
        await eng.tjs('kag.changeFullScreenOrWindow(false); return 1;')
        await new Promise((r) => setTimeout(r, 2500))
      }
      const [x, y, ww, hh, full, inner] = await box()
      const real = await eng.tjs('return System.desktopWidth + "," + System.desktopHeight;')
      const [dw, dh] = w ? [w, h - bar] : real.split(',').map(Number)
      const zoom = Math.round((inner / 1920) * 100)
      const good = !full && x >= 0 && y >= 0 && x + ww <= dw + 2 && y + hh <= dh + 2 && zoom === size && !eng.errors().length
      if (!good) bad++
      console.log(good ? '通过' : '不通过', name, `${first[4] ? '先全屏，退出后' : ''}窗口 ${x},${y} ${ww}x${hh}（${zoom}%），可用 ${dw}x${dh}`, eng.errors()[0] ?? '')
    } catch (e) {
      bad++
      console.log('失败', name, e)
    } finally {
      await eng.stop()
    }
  }),
)
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
process.exit(bad ? 1 : 0)
