// 解压导出的压缩包到系统临时目录，自动玩两条线。用法：node spike/play-zip.ts 压缩包 起点标签
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Engine } from './engine.ts'
const [, , zip, label] = process.argv
const box = mkdtempSync(join(tmpdir(), '玩家 电脑 '))
execFileSync('C:/Windows/System32/tar.exe', ['-xf', zip, '-C', box])
const inner = join(box, readdirSync(box)[0])
const eng = new Engine(join(inner, readdirSync(inner).find((f) => f.endsWith('.exe'))!), null, join(box, '记录'), { visible: true })
let ok = true
try {
  await eng.until('启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage == "title.ks"')
  const top = await eng.tjs(`var r = []; for (var i = 0; i < kag.menu.children.count; i++) { var m = kag.menu.children[i]; if (m.visible) r.add(m.caption); } return r.join(" / ");`)
  console.log("玩家看到的菜单：", top)
  ok &&= !/调试|Debug/i.test(top)
  await new Promise((d) => setTimeout(d, 2500))
  await eng.shot(join(import.meta.dirname, '.work/shots/导出-标题.png'))
  for (const [choice, want] of [[1, 'none'], [0, 'good']] as const) {
    await eng.tjs(`KAGPlaytest.start(%[ storage:'ch1.ks', label:'${label}', choices:[${choice}], until:'title.ks', stuck:8000, timeout:40000 ]); return 1;`)
    await eng.until('通关', 'KAGPlaytest.status != "running"', 45000)
    const report = await eng.tjs('return KAGPlaytest.report();')
    const end = await eng.tjs(`return sf['结局_每天的天台'] === void ? 'none' : 'good';`)
    console.log(`选第 ${choice + 1} 项：${report.split('\n')[0]}，结局记录 ${end}，好感 ${await eng.tjs('return f.小雪好感;')}`)
    const left = await eng.tjs('return kag.continueSlot + (kag.hasContinue ? "：还留着上次的进度" : "：没有留下进度");')
    console.log('续玩存档', left)
    ok &&= report.startsWith('done') && end === want && left.includes('没有留下')
  }
} catch (e) { ok = false; console.log(e) } finally {
  const errs = eng.errors()
  console.log(ok && !errs.length && !eng.modals.length ? '通过' : '失败', errs.slice(0, 5), eng.modals.slice(0, 3))
  await eng.stop()
  await new Promise((d) => setTimeout(d, 500))
  rmSync(box, { recursive: true, force: true })
}
