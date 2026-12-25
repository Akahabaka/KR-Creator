// 栞在引擎里的样子：两张立绘、三种远近、两人同台、动作，别的角色的占位立绘，以及占位背景（白天、黄昏、夜晚）和占位 CG。用法：node spike/try-shiori.ts [plain|kagex]
import { rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseKs } from '../src/core/ks.ts'
import { playRequest } from '../src/core/preview.ts'
import { addBackground, addCharacter, addShiori } from '../src/core/project.ts'
import { Engine } from '../src/main/engine.ts'
import { setFonts } from '../src/main/imaging.ts'
import { createProject, renderAll, sampleFaces, saveChapter, saveProject } from '../src/main/project.ts'

const root = resolve(import.meta.dirname, '..')
const theme = (process.argv[2] ?? 'plain') as 'plain'
setFonts(join(root, 'resources/fonts'))
const tpl = join(root, 'resources/template')
const dir = join(root, `spike/.work/栞作品-${theme}`)
rmSync(dir, { recursive: true, force: true })
let p = createProject(dir, '放学后的天台', tpl).project
p = addShiori(p, sampleFaces(dir, tpl))
;[p] = addCharacter(p, '阿树')
;[p] = addCharacter(p, '老师')
;[p] = addBackground(p, '教室')
p.theme.id = theme
p.pictures = [{ name: '约定' }]
renderAll(dir, p, tpl)
saveProject(dir, p)
const lines = ['[栞 水手服 居中 notrans]', '[栞 冬装 居中 notrans]', '[栞 水手服 远处 notrans]', '[栞 近处 notrans]', '[栞 平常距离 靠左 notrans]\n[阿树 平静 靠右 notrans]', '[阿树 退场 notrans]\n[老师 微笑 靠右 notrans]\n[栞 冬装 notrans]', '[教室 黄昏 notrans]', '[教室 夜晚 notrans]', '[ev file=约定 notrans]']
const ks = `*s_aaaa|看看\n[initscene]\n[教室 白天 notrans]\n${lines.map((l, i) => `${l}\n【栞】第 ${i + 1} 句。\n`).join('')}[结束作品]\n`
saveChapter(dir, 'ch1.ks', ks, 'utf8-bom')
const docs = new Map([['ch1.ks', parseKs(ks)]])
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true, bounds: { x: 40, y: 60, width: 1280, height: 740 } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
await eng.ready()
await sleep(1500)
await eng.shot(join(root, `spike/.work/shots/栞-${theme}-0.png`))
const s = docs.get('ch1.ks')!.scenes[0]
const r = playRequest(docs, 'ch1.ks', s.id, s.blocks.findIndex((b) => b.type === 'line'))
for (const [f, text] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + text)
await eng.play(r.file, r.scene, r.index)
await sleep(2500)
for (let i = 1; i <= lines.length; i++) {
  await eng.shot(join(root, `spike/.work/shots/栞-${theme}-${i}.png`))
  await eng.tjs('kag.onPrimaryClick(); return 1;')
  await sleep(1300)
}
console.log(eng.errors(), eng.modals)
await eng.stop()
process.exit(0)
