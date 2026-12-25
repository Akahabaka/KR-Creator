// 开发用：检查两种对话框。node spike/try-box.ts [主题]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { THEME_ACCENT, THEME_OPACITY } from '../src/core/project.ts'
import { parseKs } from '../src/core/ks.ts'
import { locate, playRequest } from '../src/core/preview.ts'
import { Engine } from '../src/main/engine.ts'
import { storyProject } from '../tests/story.ts'

const root = resolve(import.meta.dirname, '..')
const theme = (process.argv[2] ?? 'plain') as keyof typeof THEME_ACCENT
const shots = join(root, 'spike/.work/shots')
mkdirSync(shots, { recursive: true })
setFonts(join(root, 'resources/fonts'))
const tpl = join(root, 'resources/template')
const dir = join(root, 'spike/.work', `对话框 ${theme}`)
rmSync(dir, { recursive: true, force: true })
createProject(dir, '两种对话框', tpl)
const p = storyProject()
p.theme = { ...p.theme, id: theme, accent: THEME_ACCENT[theme], windowOpacity: THEME_OPACITY[theme] }
renderAll(dir, p, tpl)
saveProject(dir, p)
const long = '长长的走廊尽头有一扇没有关严的门，风从门缝里挤进来，把墙上的值日表吹得哗哗作响，像有谁在另一边不耐烦地翻着书。'
const src = `*s_aaaa|开头
[initscene]
[教室 黄昏 notrans]
[小雪 微笑 居中 notrans]
【小雪】下方的第一句。
[对话框铺满]
铺满的第一句旁白。
【小雪】铺满时名字写在正文里。
第二句旁白，接着往下排。
[小雪 惊讶 吓一跳]
【阿凛】${long}
${long}
【小雪】第六句。
第七句旁白。
【阿凛】第八句[红字]红字[正常字]，后面正常。
第九句旁白。
【小雪】第十句。
第十一句旁白。
【阿凛】第十二句。
[翻页]
翻页以后的第一句。
[回忆开始]
【小雪】铺满的回忆。
[回忆结束]
回忆结束，还是铺满。
[对话框下方]
【小雪】回到下方。${long}
【小雪】要一起走吗？
[seladd text="一起走" target=*s_bbbb]
[seladd text="再待会儿" target=*s_bbbb]
[seladd text="第三个选项，字多一些看看" target=*s_bbbb]
[select]

*s_bbbb|第二个场景
[initscene]
[教室 白天 notrans]
[对话框铺满]
新场景从铺满开始。
【小雪】在铺满时选。
[seladd text="一起走" target=*s_cccc]
[seladd text="再待会儿" target=*s_cccc]
[select]

*s_cccc|第三个场景
[initscene]
[教室 白天 notrans]
【小雪】新场景自动回到下方。
[结束作品]
`
saveChapter(dir, 'ch1.ks', src, 'utf8-bom')
saveChapter(dir, 'ch2.ks', '*s_dddd|空\n[initscene]\n空。\n[结束作品]\n', 'utf8-bom')
const docs = new Map([['ch1.ks', parseKs(src)]])
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true, bounds: { x: 40, y: 60, width: 1280, height: 740 } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ok = (name: string, good: boolean, more = '') => {
  if (!good) bad++
  console.log(good ? '通过' : '失败', name, more)
}
let bad = 0
let shot = 0
const snap = async (name: string) => eng.shot(join(shots, `box-${theme}-${String(shot++).padStart(2, '0')}-${name}.png`))
const settle = async (until: (w: NonNullable<Awaited<ReturnType<Engine['where']>>>) => boolean) => {
  for (let i = 0; i < 150; i++) {
    const w = await eng.where()
    if (w?.waiting && until(w)) return w
    await sleep(40)
  }
  return null
}
const click = () => eng.tjs(`kag.onPrimaryClick(); return 1;`)
const style = async () => (await eng.tjs(`return KAGMessageStyleNow + '|' + kag.fore.messages[0].top + '|' + kag.fore.messages[0].height + '|' + kag.fore.messages[0].y;`)).trim()
const play = async (scene: string, block: number) => {
  const r = playRequest(docs, 'ch1.ks', scene, block)
  for (const [f, text] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + text)
  await eng.play(r.file, r.scene, r.index)
}
try {
  await eng.ready()
  await sleep(600)
  // 一句句点下去
  await play('*s_aaaa', 0)
  let last = 0
  for (let i = 0; i < 24; i++) {
    const w = await settle((w) => w.index > last || w.scene !== '*s_aaaa')
    if (!w) { ok(`第 ${last + 1} 句出现`, false, JSON.stringify(await eng.where())); break }
    last = w.index
    await sleep(700)
    const at = locate(docs, w.file, w.scene, w.index)
    const b = at && docs.get('ch1.ks')!.scenes.find((s) => s.id === at.scene)!.blocks[at.block]
    console.log('  ', w.index, await style(), b && 'raw' in b ? String(b.raw).trim().slice(0, 30) : '')
    await snap(`line${w.index}`)
    if (w.index >= 20) break
    await click()
  }
  await click()
  await sleep(900)
  await snap('choice-bottom')
  // 回忆结束后黑边要撤掉
  const layers = async () => (await eng.tjs(`var r = '', k = []; k.assign(world_object.env.layers); for (var i = 0; i < k.count; i += 2) r += k[i] + ' '; return r;`)).trim()
  await play('*s_aaaa', docs.get('ch1.ks')!.scenes[0].blocks.findIndex((b) => 'raw' in b && String(b.raw).includes('铺满的回忆')))
  await settle(() => true)
  await sleep(1300)
  const during = await layers()
  await click()
  await sleep(2200)
  ok('回忆结束后黑边撤掉', /krcmemory/.test(during) && !/krcmemory/.test(await layers()), `${during} → ${await layers()}`)
  // 存档、读档、上一句
  await play('*s_aaaa', 0)
  last = 0
  for (let i = 0; i < 7; i++) {
    const w = await settle((w) => w.index > last)
    if (!w) throw new Error(`第 ${i} 步没等到：${JSON.stringify(await eng.where())} ${eng.errors()} ${eng.modals}`)
    last = w.index
    await sleep(1000)
    if (i < 6) await click()
  }
  const was = [last, await style()].join()
  await snap('before-save')
  await eng.tjs(`kag.saveBookMark(3, false); return 1;`)
  await sleep(700)
  await click()
  await settle((w) => w.index > last)
  await sleep(500)
  await eng.tjs(`rollBack(); return 1;`)
  await sleep(1500)
  await snap('back')
  ok('回到上一句，页面还在', [(await eng.where())?.index, await style()].join() === was, `${was} / ${[(await eng.where())?.index, await style()].join()}`)
  await click()
  await sleep(900)
  await click()
  await sleep(900)
  await eng.tjs(`loadFunction(3); return 1;`).catch((e) => console.log(String(e)))
  await sleep(2500)
  await snap('load')
  ok('读档，页面还在', [(await eng.where())?.index, await style()].join() === was, `${was} / ${[(await eng.where())?.index, await style()].join()}`)
  // 从铺满的中间开始播
  for (const [what, scene, find] of [['第八句', '*s_aaaa', '第八句'], ['铺满的回忆', '*s_aaaa', '铺满的回忆'], ['回到下方', '*s_aaaa', '回到下方'], ['在铺满时选', '*s_bbbb', '在铺满时选'], ['新场景自动回到下方', '*s_cccc', '新场景自动']] as const) {
    const blocks = docs.get('ch1.ks')!.scenes.find((s) => s.id === scene)!.blocks
    const i = blocks.findIndex((b) => 'raw' in b && String(b.raw).includes(find))
    await play(scene, i)
    const w = await settle((w) => locate(docs, w.file, w.scene, w.index)?.block === i)
    await sleep(900)
    const st = await style()
    ok(`从“${what}”开始播`, !!w && st.startsWith(what.includes('下方') ? 'normal' : what.includes('回忆') ? 'full_memory' : 'full'), st)
    await snap(`from-${what}`)
    if (what === '在铺满时选') {
      await click()
      await sleep(900)
      await snap('choice-full')
      await eng.tjs(`kag.selectLayer.selects[1].focus(); return 1;`)
      await sleep(300)
      await snap('choice-hover')
    }
  }
  if (process.argv[3]) {
    await play('*s_aaaa', 0)
    last = 0
    for (let i = 0; i < 5; i++) {
      const w = await settle((w) => w.index > last)
      last = w?.index ?? 0
      await sleep(900)
      await click()
    }
    await sleep(900)
    await eng.tjs(`kag.showHistoryByKey(); return 1;`)
    await sleep(900)
    await snap('history')
    await eng.tjs(`kag.hideHistory(); return 1;`)
    await sleep(500)
    for (const [name, f] of [['save', 'save.ks'], ['config', 'config.ks']]) {
      await eng.tjs(`kag.process('title.ks', '*backtotitle'); return 1;`).catch(() => 0)
      await sleep(1500)
      await eng.tjs(`${name === 'config' ? 'tf.configPage = 2; ' : ''}kag.process('${f}', '*startFromTitle'); return 1;`).catch((e) => console.log('（跳过）', String(e)))
      await sleep(1300)
      await snap(name)
    }
    await eng.tjs(`askYesNo("Quick Load?", "Confirmation", function(){}, void, 0); return 1;`)
    await sleep(700)
    await snap('ask')
  }
  console.log(bad ? `有 ${bad} 处失败` : '全部通过', eng.errors().slice(0, 6), eng.modals.slice(0, 4))
  bad += eng.errors().length
} catch (e) {
  bad++
  console.log('失败', e)
} finally {
  await eng.stop()
}
process.exit(bad ? 1 : 0)
