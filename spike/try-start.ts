// 用户截图里的那份剧本（没有“清空画面”和“结束作品”，画面排在台词后面），在真引擎里播放：标题不残留，台词在对话框里，演完回到标题。
// node spike/try-start.ts [plain|kagex|campus|noir]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setFonts } from '../src/main/imaging.ts'
import { parseKs } from '../src/core/ks.ts'
import { playRequest, wholeStory } from '../src/core/preview.ts'
import { addBackground, addCharacter, newProject, THEME_ACCENT, THEME_OPACITY } from '../src/core/project.ts'
import { Engine } from '../src/main/engine.ts'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
const root = resolve(import.meta.dirname, '..')
const id = (process.argv[2] ?? 'plain') as 'plain' | 'kagex' | 'campus' | 'noir'
setFonts(join(root, 'resources/fonts'))
const dir = join(root, 'spike/.work', `开头 ${id}`), shots = join(root, 'spike/.work/shots')
mkdirSync(shots, { recursive: true })
rmSync(dir, { recursive: true, force: true })
createProject(dir, '为', join(root, 'resources/template'))
let p = newProject('为')
p = addCharacter(addBackground(p, '教室')[0], '栞')[0]
p.theme = { ...p.theme, id, accent: THEME_ACCENT[id], windowOpacity: THEME_OPACITY[id] }
renderAll(dir, p, join(root, 'resources/template'))
saveProject(dir, p)
const src = '*a|开场\r\n【栞】你是谁？\r\n[栞 平静 居中]\r\n[教室 白天 trans="淡化"]\r\n'
saveChapter(dir, 'ch1.ks', src, 'utf8-bom')
const docs = new Map([['ch1.ks', parseKs(src)]])
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'spike/.work/engine1/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const put = (files: Record<string, string>) => { for (const [f, t] of Object.entries(files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + t) }
const box = () => eng.tjs('var m = kag.fore.messages[0]; return [m.left, m.top, m.width, m.height, m.visible, kag.conductor.curStorage].join(",");')
try {
  await eng.ready()
  await sleep(700)
  const title = await box()
  const r = playRequest(docs, 'ch1.ks', '*a', 0)
  put(r.files)
  await eng.play(r.file, r.scene, r.index)
  await sleep(1200)
  await eng.shot(join(shots, `start-${id}.png`))
  const now = await box()
  ok('台词在对话框里，不在标题那一页上', now !== title && Number(now.split(',')[1]) > 600, `${title} → ${now}`)
  ok('用系统的鼠标', (await eng.tjs('return (typeof kag.gameCursor == "Object" && kag.gameCursor !== void && kag.gameCursor.active) + "," + (kag.mouseCursorState == mcsVisible);')) === '0,1', await eng.tjs('return (typeof kag.gameCursor == "Object" && kag.gameCursor !== void && kag.gameCursor.active) + "," + (kag.mouseCursorState == mcsVisible);'))
  await eng.tjs('kag.onPrimaryClick(); return 0;')
  await sleep(1800)
  let where = ''
  for (let i = 0; i < 40 && !where.includes('title.ks'); i++) { await sleep(200); where = await box() }
  ok('演完回到标题，不会停在原地', where.includes('title.ks'), where)
  put(wholeStory(docs, 'ch1.ks'))
  ok('没有报错', !eng.errors().length && !eng.modals.length, [...eng.errors(), ...eng.modals])
} finally { await eng.stop() }
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
