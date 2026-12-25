// 一行里写两个人（新来的靠右、原来的让到左边），真引擎里两人都在、位置对。node spike/try-two.ts
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setFonts } from '../src/main/imaging.ts'
import { parseKs } from '../src/core/ks.ts'
import { playRequest } from '../src/core/preview.ts'
import { addBackground, addCharacter, newProject } from '../src/core/project.ts'
import { entrance, stageAt } from '../src/core/stage.ts'
import { Engine } from '../src/main/engine.ts'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
const root = resolve(import.meta.dirname, '..'), tpl = join(root, 'resources/template'), shots = join(root, 'spike/.work/shots')
setFonts(join(root, 'resources/fonts'))
mkdirSync(shots, { recursive: true })
const dir = join(root, 'spike/.work/两个人')
rmSync(dir, { recursive: true, force: true })
createProject(dir, '两个人', tpl)
let p = newProject('两个人')
p = addCharacter(addCharacter(addBackground(p, '教室')[0], '栞')[0], '小雨')[0]
renderAll(dir, p, tpl)
saveProject(dir, p)
const top = '*a|开场\r\n[initscene]\r\n[教室 白天 trans="淡化"]\r\n[栞 平静 居中]\r\n【栞】你是谁？\r\n'
const now = stageAt(p, new Map([['ch1.ks', parseKs(top)]]), { file: 'ch1.ks', scene: '*a' }, 3)
const src = `${top}${entrance(now, p.characters[1])}\r\n【小雨】我刚来。\r\n[结束作品]\r\n`
console.log(src.split('\r\n')[5])
saveChapter(dir, 'ch1.ks', src, 'utf8-bom')
const docs = new Map([['ch1.ks', parseKs(src)]])
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'spike/.work/engine1/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true })
try {
  await eng.ready()
  await new Promise((r) => setTimeout(r, 600))
  const r = playRequest(docs, 'ch1.ks', '*a', 3, 'ch1.ks')
  for (const [f, t] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + t)
  await eng.play(r.file, r.scene, r.index)
  await new Promise((r) => setTimeout(r, 1500))
  await eng.tjs('kag.onPrimaryClick(); return 0;')
  await new Promise((r) => setTimeout(r, 2500))
  await eng.shot(join(shots, 'two.png'))
  console.log(eng.errors(), eng.modals)
} finally { await eng.stop() }
