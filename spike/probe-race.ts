// 标题画面还没画完就跳去播放，画面会不会乱。三种情形都试：刚启动（start），回到标题后马上播放（title），场景转场到一半又从头播放（scene）。
// 用法：KRC_ENGINE=<引擎副本> node spike/probe-race.ts start|title|scene [作品文件夹名]
import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseKs } from '../src/core/ks.ts'
import { playRequest } from '../src/core/preview.ts'
import { Engine } from '../src/main/engine.ts'

const root = resolve(import.meta.dirname, '..')
const mode = process.argv[2] ?? 'start'
const dir = join(root, `spike/.work/抢播-${mode}`)
rmSync(dir, { recursive: true, force: true })
cpSync(join(root, 'spike/.work', process.argv[3] ?? '配图'), dir, { recursive: true, filter: (f) => !/[\\/]\.krc$/.test(f) })
cpSync(join(root, 'template-src/krc.tjs'), join(dir, 'data/main/krc.tjs'))
const ks = `*s_aaaa|看看\n[initscene]\n[教室 白天 ${mode === 'scene' ? 'trans=淡化 time=600' : 'notrans'}]\n【栞】第一句。\n第二句。\n[结束作品]\n`
const docs = new Map([['ch1.ks', parseKs(ks)]])
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const start = () => new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: true, bounds: { x: 40, y: 60, width: 960, height: 560 } })
const s = docs.get('ch1.ks')!.scenes[0]
const req = playRequest(docs, 'ch1.ks', s.id, s.blocks.findIndex((b) => b.type === 'line'))
const play = async (e: Engine) => {
  for (const [f, text] of Object.entries(req.files)) writeFileSync(join(e.previewDir, f), '\ufeff' + text)
  await e.play(req.file, req.scene, req.index)
}
/** 正文框在下方、标题的按钮都没了，才算画面正常。 */
const look = (e: Engine) => e.tjs('var m = kag.fore.messages[0]; return [ m.top > 500 && m.visible, kag.currentPage, m.top, m.imageHeight, m.links.count, kag.inStable, kag.conductor.curStorage ].join(" ");')
let bad = 0
const note = (what: string, got: string) => {
  const ok = got.startsWith('1 0 ') && got.split(' ')[4] === '0'
  if (!ok) bad++
  console.log(ok ? '正常' : '乱了', what, got)
}
const until = Date.now() + 25000
if (mode === 'title') {
  const e = start()
  await e.ready()
  await sleep(1200)
  for (let d = 0; d <= 480 && Date.now() < until; d += 30) {
    await e.tjs('krcTitle(); return 0;')
    await sleep(d)
    await play(e)
    await sleep(900)
    note(`回标题后 ${d} 毫秒`, await look(e))
  }
  await e.stop()
} else if (mode === 'scene') {
  const e = start()
  await e.ready()
  await sleep(1000)
  for (let d = 0; d <= 900 && Date.now() < until; d += 60) {
    await play(e)
    await sleep(d)
    await play(e)
    await sleep(1500)
    note(`播放 ${d} 毫秒后又播放`, await look(e))
  }
  await e.stop()
} else {
  for (let i = 0; Date.now() < until; i++) {
    const e = start()
    await e.ready()
    const d = (i % 4) * 20
    await sleep(d)
    await play(e)
    await sleep(1200)
    note(`启动后 ${d} 毫秒`, await look(e))
    if (i === 0) await e.shot(join(root, `spike/.work/shots/抢播-${mode}.png`))
    await e.stop()
  }
}
console.log(bad ? `乱了 ${bad} 次` : '都正常')
process.exit(0)
