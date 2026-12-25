// 每个演出预设各放一场，在引擎里真的演一遍，中途截图，并收集报错。
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ACTIONS, DISTANCES, POSITIONS, TIMES, TRANSITIONS } from '../src/core/names.ts'
import { ENTRIES } from '../src/core/tags.ts'
import { Engine } from '../src/main/engine.ts'
import { setFonts } from '../src/main/imaging.ts'
import { openProject, upgrade } from '../src/main/project.ts'
const root = resolve(import.meta.dirname, '..')
const dir = join(root, 'spike/.work/预设')
const shots = join(root, 'spike/.work/shots/preset')
rmSync(dir, { recursive: true, force: true }); rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true })
cpSync(join(root, 'spike/.work/作品 kagex'), dir, { recursive: true })
setFonts(join(root, 'resources/fonts'))
upgrade(dir, openProject(dir).project, join(root, 'resources/template'))
// [名字, 指令, 演多久后截图]
const list: [string, string, number][] = [
  ...ACTIONS.map((a) => [a.name, `[小雪 ${a.name}]`, 220] as [string, string, number]),
  ...POSITIONS.map((a) => [a.name, `[小雪 ${a.name}]`, 500] as [string, string, number]),
  ...DISTANCES.map((a) => [a.name, `[小雪 ${a.name}]`, 500] as [string, string, number]),
  ...TIMES.map((a) => [a.name, `[教室 ${a.name} trans="淡化"]`, 1300] as [string, string, number]),
  ...TRANSITIONS.map((a) => [a.name, `[天台 白天 trans="${a.name}"]`, 450] as [string, string, number]),
  ...ENTRIES.filter((e) => e.group === 'camera').map((e) => [e.title, e.example.split('\n')[0], 250] as [string, string, number]),
]
const text = ENTRIES.filter((e) => e.group === 'text')
const ks = [
  ...list.map(([, t], i) => `*p${i}|试\n[initscene]\n[教室 白天]\n[小雪 平静 居中]\n起点。\n${t}\n演完了。\n[结束作品]\n`),
  ...text.map((e, i) => `*t${i}|试\n[initscene]\n[教室 白天]\n起点。\n${e.id === 'reset' ? '一般[大字]大[正常字]一般' : e.example}\n演完了。\n[结束作品]\n`),
].join('')
const eng = new Engine({ exe: process.env.KRC_ENGINE ?? join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/probe'), mute: true, bounds: { x: 40, y: 60, width: 960, height: 540 } })
writeFileSync(join(eng.previewDir, 'ch1.ks'), '\ufeff' + ks.replace(/\n/g, '\r\n'))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const bad: string[] = []
const run = async (id: string, name: string, wait: number, n: number) => {
  await eng.play('ch1.ks', `*${id}`, 0)
  await sleep(150)
  let ready = false
  for (let i = 0; i < 80 && !ready; i++) { const w = await eng.where(); ready = !!w?.waiting && w.scene === `*${id}` && w.index === 1 && (await eng.tjs('return kag.inStable ? 1 : 0;')) === '1'; await sleep(40) }
  if (!ready) bad.push(`${name}：没到起点`)
  await sleep(120)
  await eng.tjs('kag.onPrimaryClick(); return 0;')
  await sleep(wait)
  await eng.shot(join(shots, `${String(n).padStart(2, '0')}-${name}.png`))
  let at = ''
  for (let i = 0; i < 120; i++) { const w = await eng.where(); at = JSON.stringify(w); if (w?.waiting && w.index >= 2) { at = ''; break } await sleep(50) }
  const errs = eng.errors()
  if (errs.length || at) bad.push(`${name}：${at} ${errs.slice(0, 2).join(' / ')}`)
}
try {
  await eng.ready()
  let n = 0
  // 播到结局、回到标题之后，还能接着播别的
  await eng.play('ch1.ks', '*p0', 2)
  await sleep(1500)
  await eng.tjs('kag.onPrimaryClick(); return 0;')
  for (let i = 0; i < 100 && (await eng.where())?.file !== 'title.ks'; i++) await sleep(60)
  await sleep(1500)
  const where = await eng.where()
  await eng.shot(join(shots, '00-结局之后.png'))
  console.log('结局之后', JSON.stringify(where))
  for (const [i, [name, , wait]] of list.entries()) await run(`p${i}`, name, wait, n++)
  for (const [i, e] of text.entries()) await run(`t${i}`, e.title, 700, n++)
} catch (e) { bad.push(String(e)) } finally {
  console.log(`试了 ${list.length + text.length} 个`, bad.length ? bad.join('\n') : '全部正常', eng.modals)
  await eng.stop()
}
