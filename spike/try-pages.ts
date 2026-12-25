// 开发用：在真引擎里把一套主题的每个界面截图。先跑 try-template.ts 造出作品。node spike/try-pages.ts [主题]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseKs } from '../src/core/ks.ts'
import { playRequest } from '../src/core/preview.ts'
import { Engine } from '../src/main/engine.ts'
import { CH1, CH2 } from '../tests/story.ts'

const root = resolve(import.meta.dirname, '..')
const theme = process.argv[2] ?? 'plain'
const shots = join(root, 'spike/.work/shots')
mkdirSync(shots, { recursive: true })
const dir = join(root, 'spike/.work', `作品 ${theme}`)
const docs = new Map([['ch1.ks', parseKs(CH1)], ['ch2.ks', parseKs(CH2)]])
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true, bounds: { x: 40, y: 60, width: 1280, height: 740 } })
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const run = (code: string) => eng.tjs(`${code}; return 1;`).catch((e) => console.log('  出错', code.slice(0, 60), String(e).slice(0, 200)))
const snap = (n: string) => eng.shot(join(shots, `page-${theme}-${n}.png`))
const title = async () => { await run(`kag.process('title.ks', '*backtotitle')`); await sleep(1600) }
try {
  await eng.ready()
  await sleep(700)
  const s = docs.get('ch1.ks')!.scenes[0]
  const r = playRequest(docs, 'ch1.ks', s.id, s.blocks.findIndex((b) => b.type === 'line'))
  for (const [f, text] of Object.entries(r.files)) writeFileSync(join(eng.previewDir, f), '\ufeff' + text)
  await eng.play(r.file, r.scene, r.index)
  await sleep(1500)
  for (let i = 0; i < 3; i++) { await run(`kag.onPrimaryClick()`); await sleep(1200) }
  await run(`kag.saveBookMark(0, false)`)
  await sleep(500)
  await run(`kag.showHistoryByKey()`); await sleep(1200); await snap('history')
  await run(`kag.hideHistory()`); await sleep(500)
  await run(`sf.clear = true; kag.goToStart()`); await sleep(2500)
  await title(); await snap('title')
  for (const [mode, n] of [[1, 'cg'], [2, 'replay'], [3, 'music'], [4, 'search'], [6, 'chart']] as const) {
    await title()
    await run(`sf.extramode = ${mode}; kag.process('title.ks', '*extra')`)
    await sleep(2200)
    await snap(n)
  }
  await title()
  await run(`kag.process('load.ks', '*startFromTitle')`); await sleep(1500); await snap('load')
  await title()
  await run(`kag.process('config.ks', '*startFromTitle')`); await sleep(1500)
  for (const n of [2, 3, 4, 5, 6, 7]) { await run(`setConfigPage(${n})`); await sleep(900); await snap(`config${n}`) }
  await title()
  await run(`kag.openMenuDropDown(0, false)`); await sleep(900); await snap('menu0')
  await run(`kag.openMenuDropDown(1, false)`); await sleep(900); await snap('menu1')
  await run(`kag.closeMenuDropDown()`); await sleep(600)
  await title()
  await run(`KAGShowManual()`); await sleep(1500); await snap('manual')
} catch (e) {
  console.log('失败', e)
} finally {
  console.log('报错', eng.errors().slice(0, 5), eng.modals.slice(0, 4))
  await eng.stop()
}
process.exit(0)
