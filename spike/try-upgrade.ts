// 用旧版做的作品（带自绘指针、旧版本号），打开后换成新的引擎文件：指针没了，剧本不动，玩家看到的是系统鼠标。node spike/try-upgrade.ts
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setFonts } from '../src/main/imaging.ts'
import { Engine } from '../src/main/engine.ts'
import { createProject, outdated, upgrade } from '../src/main/project.ts'
const root = resolve(import.meta.dirname, '..'), tpl = join(root, 'resources/template')
setFonts(join(root, 'resources/fonts'))
const dir = join(root, 'spike/.work/旧作品')
rmSync(dir, { recursive: true, force: true })
const { project } = createProject(dir, '旧作品', tpl)
const sample = join(root, 'vendor/sample/data')
const old = join(dir, 'data')
copyFileSync(join(sample, 'main/cursors.csv'), join(old, 'main/cursors.csv'))
const names = ['default', 'pointed', 'click', 'text', 'drag']
for (const n of names) copyFileSync(join(sample, `image/cursor_${n}.png`), join(old, 'image', `cursor_${n}.png`))
writeFileSync(join(old, 'main/krc_version.txt'), '旧版')
const ks = join(old, 'scenario/ch1.ks')
writeFileSync(ks, '\ufeff*a|开场\r\n【栞】你是谁？\r\n')
const cursor = async (label: string) => {
  const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'spike/.work/engine1/krkrz.exe'), data: old, work: join(dir, `.krc/${label}`), mute: true })
  try { await eng.ready(); return await eng.tjs('return (typeof kag.gameCursor == "Object" && kag.gameCursor !== void && kag.gameCursor.active) + "," + (kag.mouseCursorState == mcsVisible);') } finally { await eng.stop() }
}
const before = await cursor('old')
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
ok('旧作品原来用自绘指针', before.startsWith('1'), before)
ok('看得出作品是旧的', outdated(dir, tpl))
upgrade(dir, project, tpl)
ok('指针的表和图都删了', !existsSync(join(old, 'main/cursors.csv')) && names.every((n) => !existsSync(join(old, 'image', `cursor_${n}.png`))))
ok('剧本没动', readFileSync(ks, 'utf8') === '\ufeff*a|开场\r\n【栞】你是谁？\r\n')
const after = await cursor('new')
ok('现在用系统鼠标', after === '0,1', after)
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
