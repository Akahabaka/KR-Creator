// 开发用：用模板造一个作品，在真引擎里逐句播放并截图。node spike/try-template.ts [plain|kagex|campus|noir]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { THEME_ACCENT, THEME_OPACITY } from '../src/core/project.ts'
import { parseKs } from '../src/core/ks.ts'
import { locate, playRequest } from '../src/core/preview.ts'
import { Engine } from '../src/main/engine.ts'
import { CH1, CH2, storyProject } from '../tests/story.ts'

const root = resolve(import.meta.dirname, '..')
const theme = (process.argv[2] ?? 'plain') as 'plain' | 'kagex' | 'campus' | 'noir'
const shots = join(root, 'spike/.work/shots')
mkdirSync(shots, { recursive: true })
setFonts(join(root, 'resources/fonts'))
const tpl = join(root, 'resources/template')
const dir = join(root, 'spike/.work', `作品 ${theme}`)
rmSync(dir, { recursive: true, force: true })
let t = performance.now()
createProject(dir, '放学后的天台', tpl)
console.log('新建作品', Math.round(performance.now() - t), 'ms')
const p = storyProject()
p.theme = { ...p.theme, id: theme, accent: THEME_ACCENT[theme], windowOpacity: THEME_OPACITY[theme] }
t = performance.now()
renderAll(dir, p, tpl)
console.log('生成图片', Math.round(performance.now() - t), 'ms')
saveProject(dir, p)
saveChapter(dir, 'ch1.ks', CH1, 'utf8-bom')
saveChapter(dir, 'ch2.ks', CH2, 'utf8-bom')
const docs = new Map([['ch1.ks', parseKs(CH1)], ['ch2.ks', parseKs(CH2)]])

const work = join(dir, '.krc/preview')
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work, mute: true, bounds: { x: 40, y: 60, width: 1280, height: 740 } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let bad = 0
try {
  t = performance.now()
  await eng.ready()
  console.log('引擎就绪', Math.round(performance.now() - t), 'ms')
  await sleep(700)
  await eng.shot(join(shots, `${theme}-title.png`))
  let n = 0
  for (const [file, doc] of docs)
    for (const s of doc.scenes)
      for (const [i, b] of s.blocks.entries()) {
        if (b.type !== 'line') continue
        const r = playRequest(docs, file, s.id, i)
        for (const [f, text] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + text)
        const t0 = performance.now()
        await eng.play(r.file, r.scene, r.index)
        let hit = false
        while (!hit && performance.now() - t0 < 6000) {
          const w = await eng.where()
          const at = w && w.waiting ? locate(docs, w.file, w.scene, w.index) : null
          hit = !!at && at.scene === s.id && at.block === i
          await sleep(20)
        }
        const errs = eng.errors()
        if (!hit || errs.length) bad++
        console.log(hit && !errs.length ? '通过' : '失败', s.title, i, Math.round(performance.now() - t0), 'ms', b.raw.trim(), errs[0] ?? '')
        await sleep(1100)
        await eng.shot(join(shots, `${theme}-p${n++}.png`))
      }
  const on = async () => (await eng.tjs(`var k = [], s = ''; k.assign(world_object.env.characters); for (var i = 0; i < k.count; i += 2) if (k[i+1].isShowBU()) s += k[i] + ' '; return s;`)).trim().split(' ').sort().join(' ')
  for (const [file, scene, block, want] of [['ch1.ks', '*s_cccc', 1, '小雪'], ['ch1.ks', '*s_bbbb', 3, '小雪 阿凛'], ['ch2.ks', '*s_eeee', 1, '小雪']] as const) {
    const r = playRequest(docs, file, scene, block)
    for (const [f, text] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + text)
    await eng.play(r.file, r.scene, r.index)
    await sleep(1200)
    const got = await on()
    if (got !== want) bad++
    console.log(got === want ? '通过' : '失败', scene, '在场', got)
  }
  for (const [name, s, l] of [['config', 'config.ks', '*startFromTitle'], ['load', 'load.ks', '*startFromTitle'], ['cgmode', 'cgmode.ks', ''], ['music', 'musicmode.ks', ''], ['chart', 'chart.ks', ''], ['replay', 'replay.ks', ''], ['search', 'searchmode.ks', '']]) {
    await eng.tjs(`kag.process('title.ks', '*backtotitle'); return 1;`)
    await sleep(1500)
    await eng.tjs(`kag.process('${s}', '${l}'); return 1;`).catch((e) => console.log(name, String(e)))
    await sleep(1300)
    await eng.shot(join(shots, `${theme}-z${name}.png`))
  }
} catch (e) {
  bad++
  console.log('失败', e)
} finally {
  console.log(bad ? `有 ${bad} 处失败` : '全部通过', eng.errors().slice(0, 5), eng.modals.slice(0, 4))
  await eng.stop()
}
process.exit(bad ? 1 : 0)
