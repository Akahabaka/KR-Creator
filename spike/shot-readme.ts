// 开发用：做一部演示作品，给 README 拍图，存到 spike/.work/shots/readme-*.png。再用 readme-images.py 压成 docs/images 里的图。
// 图里只有教室背景，不出现立绘。用法：node spike/shot-readme.ts [exe]，然后 python spike/readme-images.py
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseKs } from '../src/core/ks.ts'
import { playRequest } from '../src/core/preview.ts'
import { addBackground, addCharacter, setOriginal } from '../src/core/project.ts'
import { Engine } from '../src/main/engine.ts'
import { setFonts } from '../src/main/imaging.ts'
import { createProject, keepOriginal, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
import { launch, shots, work } from './app.ts'

const root = resolve(import.meta.dirname, '..')
setFonts(join(root, 'resources/fonts'))
const tpl = join(root, 'resources/template')
const dir = join(work, '配图')
rmSync(dir, { recursive: true, force: true })
mkdirSync(shots, { recursive: true })

let p = addBackground(addCharacter(createProject(dir, '放学后，等一场雪', tpl).project, '小雪')[0], '教室')[0]
const room = p.backgrounds[0].id
for (const [time, f] of [['day', '背景-白天.jpg'], ['eve', '背景-黄昏.jpg']] as const) p = setOriginal(p, { kind: 'background', background: room, time }, keepOriginal(dir, join(root, 'template-src/art', f)))
p = { ...p, values: [{ name: '小雪好感', kind: 'number', initial: 0 }], chapters: [{ file: 'ch1.ks', title: '第一章　秋' }, { file: 'ch2.ks', title: '第二章　冬' }] }
const text = {
  'ch1.ks': `*s_open|放学后
[initscene]
[教室 黄昏 trans="淡化"]
铃声响过很久了，教室里只剩我一个人。
夕阳从窗边一格一格地挪过来，停在稿纸上。
【小雪】你还没回去吗？
声音是从走廊传来的，我把稿纸往书底下塞了塞。
【小雪】又在写小说呀。[停顿]给我看看？
[seladd text="把稿纸递出去" target=*s_read]
[seladd text="还没写完，下次吧" target=*s_hide]
[select]

*s_read|第一个读者
[eval exp="f.小雪好感 += 1"]
她读得很慢，夕阳从第一页走到了最后一页。
【小雪】结尾呢？
【小雪】写好了，要第一个给我看。[大字]说定了。[正常字]
[jump storage=ch2.ks target=*s_snow]

*s_hide|没说出口
【小雪】好吧，那我等你写完。
脚步声远了。稿纸还压在书底下。
[jump storage=ch2.ks target=*s_snow]
`,
  'ch2.ks': `*s_snow|第一场雪
[initscene]
[教室 白天 trans="淡化"]
【小雪】听说今天会下雪。
【小雪】小说，写完了吗？
[jump cond="f.小雪好感 >= 1" target=*s_good]
[jump target=*s_bye]

*s_good|写给你的结尾
【小雪】原来最后一页，写的是今天。
[结束作品 name="等到了雪"]

*s_bye|雪停以后
等我抬起头，窗外已经全白了。
[结束作品 name="没寄出的稿子"]
`,
}
renderAll(dir, p, tpl)
saveProject(dir, p)
for (const [f, t] of Object.entries(text)) saveChapter(dir, f, t, 'utf8-bom')

// ---- 软件界面
const { app, page, logs, works } = await launch({ fresh: true, exe: process.argv[2], size: [1440, 900] })
const wait = (ms: number) => page.waitForTimeout(ms)
const shot = (n: string) => page.screenshot({ path: join(shots, `readme-${n}.png`), caret: 'initial' })
const dark = async (on: boolean) => { if ((await page.evaluate(() => document.documentElement.dataset.theme === 'dark')) !== on) { await page.locator('.topbar .btn').last().click(); await wait(300) } }
try {
  cpSync(dir, join(works, '放学后，等一场雪'), { recursive: true })
  await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }) }, join(works, '放学后，等一场雪'))
  await page.waitForSelector('.home')
  await page.keyboard.press('Control+o')
  await page.waitForSelector('.react-flow__node', { timeout: 60000 })
  await wait(1500)
  await dark(false)
  await page.locator('.react-flow__node').first().click()
  await page.mouse.move(700, 800)
  await wait(400)
  await shot('graph')
  await page.keyboard.press('Control+2')
  await wait(900)
  await page.locator('.script .line', { hasText: '又在写小说' }).locator('.say').click()
  await page.keyboard.press('End')
  await page.mouse.move(700, 800)
  await wait(900)
  await shot('script')
  await dark(true)
  await page.keyboard.press('Control+u')
  await wait(1200)
  await page.locator('.cm-line', { hasText: '教室 黄昏' }).click()
  await wait(900)
  await shot('source')
  await page.keyboard.press('Control+u')
} catch (e) {
  console.log(e, logs.slice(-6))
} finally {
  await app.close()
}

// ---- 游戏画面
text['ch1.ks'] += `
*s_full|独白
[initscene]
[教室 白天 notrans]
[对话框铺满]
第一场雪落下来的时候，我正写到最后一页。
窗外很安静，粉笔灰还浮在光里。
【小雪】写完了吗？
走廊上传来一句，很轻，像怕把雪吵醒。
[结束作品]
`
saveChapter(dir, 'ch1.ks', text['ch1.ks'], 'utf8-bom')
const docs = new Map(Object.entries(text).map(([f, t]) => [f, parseKs(t)]))
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true, bounds: { x: 40, y: 60, width: 1280, height: 740 } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
await eng.ready()
for (const [scene, line, clicks, name] of [['*s_open', '又在写小说', 2, 'game-choice'], ['*s_full', '第一场雪', 3, 'game-full']] as const) {
  const s = docs.get('ch1.ks')!.scenes.find((x) => x.id === scene)!
  const r = playRequest(docs, 'ch1.ks', s.id, s.blocks.findIndex((b) => b.type === 'line' && b.raw.includes(line)), 'ch1.ks')
  for (const [f, t] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + t)
  await eng.play(r.file, r.scene, r.index)
  await sleep(2500)
  for (let i = 0; i < clicks; i++) { await eng.tjs('kag.onPrimaryClick(); return 1;'); await sleep(1500) }
  await eng.shot(join(shots, `readme-${name}.png`))
}
console.log(eng.errors(), eng.modals)
await eng.stop()
process.exit(0)
