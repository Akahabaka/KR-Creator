// 用法：node spike/test-engine.ts
// 屏幕上会出现一个静音的游戏小窗口。验证：中文标签、字体、路径；逐句改写后从那一句播放；
// 选项分支与中文变量；改稿后旧存档还能读。
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { decode, encode, parse, print, setLineText } from './ks-core.ts'
import { Engine } from './engine.ts'
import { makeProject } from './make-project.ts'

const root = resolve(import.meta.dirname, '..')
const work = join(root, 'spike/.work')
const dir = join(work, '测试 作品 A')
const ks = join(dir, 'data/scenario/ch1.ks')
makeProject(join(root, 'vendor'), dir)
const eng = new Engine(join(dir, 'krkrz.exe'), join(dir, 'data'), join(work, '运行 记录 A'), { visible: true })

let failed = 0
const check = (name: string, ok: boolean, more = '') => {
  if (!ok) failed++
  console.log(`${ok ? '通过' : '失败'}  ${name}${more ? '  ' + more : ''}`)
}
const shown = `(kag.inStable && kag.clickWaiting && world_object.player.working && world_object.player.scenario !== void && world_object.player.curTextId > 0 ? world_object.player.scenario.texts[world_object.player.curTextId - 1][2] : '')`
const waitText = (t: string) => eng.until(`显示“${t}”`, `${shown} == ${JSON.stringify(t)}`, 8000)
const playFrom = (label: string, n: number) =>
  eng.tjs(`world_object.player.seek('ch1.ks', '${label}', ${n}); kag.process('ch1.ks', '${label}'); return 1;`)
const next = () => eng.tjs('kag.onPrimaryClick(); return 1;')

try {
  const boot = await eng.until('引擎启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage != ""')
  console.log(`启动 ${Math.round(boot)} ms`)
  await eng.tjs(`kag.process('ch1.ks', '*s_0001'); return 1;`)
  await waitText('你还没回去吗？')
  check('中文目录、中文标签、中文角色名', true)
  await eng.shot(join(work, '1-第一句.png'))

  // 逐句改写，每次从被改的那一句播放
  const src = decode(readFileSync(ks))!
  const segs = parse(src.text)
  const times: number[] = []
  let label = ''
  let n = 0
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    if (s.kind === 'label') [label, n] = [s.id, 0]
    if (s.kind !== 'line') continue
    n++
    const text = `改稿第${i}段，龘靐齉。`
    const t = performance.now()
    writeFileSync(ks, encode(print(segs.with(i, setLineText(s, text))), src.encoding))
    // 条件分支里的台词，要先代入满足条件的数值才播得到
    await eng.tjs(`f.小雪好感 = ${s.text === '早上好！' ? 3 : 1}; return 1;`)
    await playFrom(label, n)
    try {
      await waitText(text)
      times.push(performance.now() - t)
    } catch (e) {
      check(`改写后播放 ${label} 第 ${n} 句`, false, `${(e as Error).message}；实际：${await eng.tjs(`return ${shown};`)}`)
    }
  }
  times.sort((a, b) => a - b)
  check('逐句改写并从该句播放', times.length === 9, `${times.length}/9 句，中位 ${Math.round(times[4])} ms，最慢 ${Math.round(times.at(-1)!)} ms`)
  await eng.shot(join(work, '2-改稿.png'))
  writeFileSync(ks, encode(src.text, src.encoding))

  // 两条分支：一起走好感 3，再待会儿好感 1
  for (const [pick, like, mid, end] of [[0, 3, '那就一起走吧。', '早上好！'], [1, 1, '那我先走了。', '……早。']] as const) {
    await playFrom('*s_0001', 4)
    await waitText('你在听我说话吗？')
    await next()
    await eng.until('选项出现', 'kag.selectShowing && kag.inStable && kag._selectLayer !== void && kag._selectLayer.selects.count == 2', 8000)
    if (pick === 0) await eng.shot(join(work, '3-选项.png'))
    await eng.tjs(`var sl = kag._selectLayer; sl.onButtonClick(sl.selects[${pick}]); return 1;`)
    await waitText(mid)
    if (pick === 0) await eng.tjs('kag.saveBookMark(1); return 1;')
    await next()
    await waitText(end)
    check(`分支 ${pick + 1}`, (await eng.tjs('return f.小雪好感;')) === String(like), `好感 ${like} → “${end}”`)
  }

  // 在存档点之前插入两句，再读旧档
  writeFileSync(ks, encode(src.text.replace('风吹起了窗帘。', '风吹起了窗帘。\r\n新加的一句。\r\n又加一句。'), src.encoding))
  await playFrom('*s_0001', 1)
  await waitText('你还没回去吗？')
  await eng.tjs('kag.loadBookMark(1); return 1;')
  await waitText('那就一起走吧。')
  check('改稿后读旧存档', (await eng.tjs('return f.小雪好感;')) === '3', '回到“那就一起走吧。”，好感 3')
} catch (e) {
  check('运行中断', false, (e as Error).message)
  if (eng.alive) await eng.shot(join(work, 'x-出错.png')).catch(() => {})
} finally {
  check('引擎没有报错', !eng.errors().length && !eng.modals.length, [...eng.errors(), ...eng.modals].slice(0, 4).join(' / '))
  await eng.stop()
}
process.exit(failed ? 1 : 0)
