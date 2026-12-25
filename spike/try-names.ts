// 英文和中英混写的名字：角色、背景、表情在预览和导出的游戏里都认得。用法：node spike/try-names.ts
import { rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { addBackground, addCharacter } from '../src/core/project.ts'
import { Engine } from '../src/main/engine.ts'
import { Engine as Game } from './engine.ts'
import { exportGame } from '../src/main/export.ts'
import { renderIcon } from '../src/main/icon.ts'
import { setFonts } from '../src/main/imaging.ts'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'

const root = resolve(import.meta.dirname, '..')
const tpl = join(root, 'resources/template')
const dir = join(root, 'spike/.work/英文名')
rmSync(dir, { recursive: true, force: true })
setFonts(join(root, 'resources/fonts'))
let p = createProject(dir, '英文名', tpl).project
const NAMES = ['Alice', '小A', 'KTV', 'Selina', 'BGMaster']
for (const n of NAMES) p = addCharacter(p, n)[0]
p = addBackground(p, 'Room')[0]
p.characters[0].faces[1].name = 'Happy'
renderAll(dir, p, tpl)
saveProject(dir, p)
const ks = `*s_aaaa|看看\r\n[initscene]\r\n[Room 白天 notrans]\r\n[Alice Happy 靠左 notrans]\r\n【Alice】第一句。\r\n${NAMES.slice(1).map((n) => `[${n} 微笑 靠右 notrans]\r\n【${n}】我是${n}。\r\n[${n} 退场 notrans]\r\n`).join('')}[结束作品]\r\n`
saveChapter(dir, 'ch1.ks', ks, 'utf8-bom')
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function look(where: string, data: string, preview: boolean) {
  const eng = new Engine({ exe: join(root, 'resources/engine/krkrz.exe'), data, work: join(dir, `.krc/${where}`), mute: true, bounds: { x: 40, y: 60, width: 960, height: 570 } })
  if (preview) writeFileSync(join(eng.previewDir, 'ch1.ks'), '\ufeff' + ks)
  await eng.ready()
  for (const [i, n] of NAMES.entries()) {
    await eng.play('ch1.ks', '*s_aaaa', i + 1)
    await sleep(1500)
    // 场上有没有这个人、是不是显示着
    const on = await eng.tjs(`var c = world_object.env.getCharacter(${JSON.stringify(n)}); return c === void ? "没有这个角色" : c.isShowBU() ? "在场" : "不在场";`)
    ok(`${where}：${n} 在场`, on === '在场', on)
    await eng.shot(join(root, `spike/.work/shots/名字-${where}-${i}.png`))
  }
  ok(`${where}：没有报错`, !eng.errors().length && !eng.modals.length, [eng.errors(), eng.modals])
  await eng.stop()
}
await look('预览', join(dir, 'data'), true)
// 导出的游戏：剧本是编译过的，再看一遍
const icon = renderIcon(dir, p)
const made = await exportGame(dir, p, icon, { tool: join(root, 'resources/release/kagex-release.exe'), engines: join(root, 'resources/release/engines'), cache: join(root, 'spike/.work/export-cache'), notices: join(root, 'resources/notices') }, () => {})
const eng = new Game(join(made.folder, '英文名.exe'), null, join(dir, '.krc/游戏'), { visible: true })
await eng.until('启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage == "title.ks"')
for (const [i, n] of NAMES.entries()) {
  await eng.tjs(`krcPlay("ch1.ks", "*s_aaaa", ${i + 1}); return 1;`)
  await sleep(1500)
  const on = await eng.tjs(`var c = world_object.env.getCharacter(${JSON.stringify(n)}); return c === void ? "没有这个角色" : c.isShowBU() ? "在场" : "不在场";`)
  ok(`导出：${n} 在场`, on === '在场', on)
}
ok('导出：没有弹出报错', !eng.modals.length, eng.modals)
await eng.stop()
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
process.exit(bad ? 1 : 0)
