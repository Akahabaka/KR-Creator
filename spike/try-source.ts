// 导出源码工程：在软件里导出，用“运行游戏.bat”跑起来，改剧本、看报错行、从游戏跳回编辑器，再用“打包.bat”打包。用法：node spike/try-source.ts [exe]
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SCRIPT_ERROR } from '../src/core/ide.ts'
import { launch, shots, work } from './app.ts'
import { Engine } from './engine.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 kagex', exe: process.argv[2] })
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const sleep = (n: number) => new Promise((r) => setTimeout(r, n))
const out = join(works, '样例/导出')
const root = join(out, '放学后的天台 源码')
try {
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.locator('.topbar button', { hasText: '导出' }).click()
  await page.locator('.dialog .segments button', { hasText: '源码' }).click()
  await page.waitForTimeout(300)
  await shot('source-0')
  const run = async () => {
    await page.locator('.dialog button', { hasText: '导出源码' }).click()
    await page.waitForFunction(() => /源码导出好了|notice bad/.test(document.querySelector('.dialog')?.innerHTML ?? ''), undefined, { timeout: 60000 })
  }
  await run()
  ok('源码导出好了', existsSync(join(root, 'README.md')), await page.locator('.dialog').innerText())
  await shot('source-1')
  // 再导出一次不能盖掉第一份，里面可能有人改过
  writeFileSync(join(root, '我的笔记.txt'), '别动')
  await page.keyboard.press('Escape')
  await page.locator('.topbar button', { hasText: '导出' }).click()
  await page.locator('.dialog .segments button', { hasText: '源码' }).click()
  await run()
  ok('再导出一次另起名字，第一份不动', existsSync(join(root, '我的笔记.txt')) && existsSync(join(out, '放学后的天台 源码 2/README.md')), readdirSync(out))
  // 导出的那份还能用 KR Creator 接着写
  await page.keyboard.press('Escape')
  // 在外面加了一章，又放了一个不是剧本的 ch4.ks
  const second = join(out, '放学后的天台 源码 2')
  writeFileSync(join(second, 'data/scenario/第三章.ks'), '\ufeff*s_new|雨天\r\n[initscene]\r\n下雨了。\r\n[结束作品]\r\n')
  writeFileSync(join(second, 'data/scenario/ch4.ks'), '; 我的草稿\r\n')
  const again = await page.evaluate(async (d) => {
    const krc = (window as unknown as { krc: { call: (n: string, ...a: unknown[]) => Promise<{ files: object; added: string[] }> } }).krc
    const o = await krc.call('open', d)
    await krc.call('saveChapter', 'ch4.ks', '*s_x|新章\r\n', 'utf8')
    return [Object.keys(o.files).join(), o.added.join()]
  }, second)
  ok('导出的源码能用 KR Creator 打开，外面加的章节收了进来', again.join('|') === 'ch1.ks,ch2.ks,第三章.ks|第三章.ks', again)
  const moved = readdirSync(join(second, '.krc/removed'))
  ok('新章节和已有的文件重名时，旧文件挪到一边', moved.length === 1 && readFileSync(join(second, '.krc/removed', moved[0]), 'utf8') === '; 我的草稿\r\n', moved)
  ok('没有报错', !logs.some((l) => /pageerror|\[error\]/.test(l) && !/404/.test(l)), logs.slice(0, 5))
} catch (e) { ok('在软件里导出', false, e) } finally { await app.close() }

for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) if (f.name.endsWith('.json') && f.parentPath.includes('.vscode')) JSON.parse(readFileSync(join(f.parentPath, f.name), 'utf8'))
// 打包和运行用的是两份引擎，可以同时进行
const pack = spawn('cmd.exe', ['/c', '.\\打包.bat', 'quiet'], { cwd: join(out, '放学后的天台 源码 2'), env: { ...process.env, SDL_AUDIO_DRIVER: 'dummy' } })
let packLog = ''
pack.stdout.on('data', (b) => (packLog += b))
pack.stderr.on('data', (b) => (packLog += b))
const packed = new Promise<number | null>((done) => pack.on('close', done))

// 假的 code 命令，把收到的参数记下来
const fake = join(work, '假的 code')
mkdirSync(fake, { recursive: true })
writeFileSync(join(fake, 'code.cmd'), '@echo off\r\nchcp 65001 >nul\r\n>"%~dp0got.txt" echo %*\r\n')
writeFileSync(join(fake, 'got.txt'), '')
const rec = join(work, '源码记录')
const eng = new Engine('cmd.exe', null, rec, { visible: true, before: ['/c', join(root, '运行游戏.bat')], env: { PATH: `${fake};${process.env.PATH}` } })
const ks = join(root, 'data/scenario/ch1.ks')
const orig = readFileSync(ks, 'utf8')
try {
  await eng.until('启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage == "title.ks"')
  ok('双击就能运行', true)
  ok('存档放在工程自己的文件夹里', existsSync(join(root, 'savedata')))
  const menu = await eng.tjs('var r = []; for (var i = 0; i < kag.menu.children.count; i++) { var m = kag.menu.children[i]; if (m.visible) r.add(m.caption); } return r.join(" / ");')
  ok('有调试菜单', /调试|Debug/.test(menu), menu)
  console.log('调试菜单：', await eng.tjs('var r = [], d = kag.debugMenu; for (var i = 0; i < d.children.count; i++) r.add(d.children[i].caption); return r.join(" / ");'))
  await eng.tjs('kag.process("ch1.ks", "*s_aaaa"); return 0;')
  await sleep(1800)

  const line = Number(await eng.tjs('return KAGDebugHere().line;'))
  await eng.tjs('KAGDebugOpenInEditor(); return 0;')
  for (let i = 0; i < 40 && !readFileSync(join(fake, 'got.txt'), 'utf8').trim(); i++) await sleep(50)
  const got = readFileSync(join(fake, 'got.txt'), 'utf8').trim()
  ok('从游戏能跳到编辑器里的那一行', /^--goto "?.*放学后的天台 源码.*ch1\.ks:\d+"?$/i.test(got) && got.includes(`:${line}`), [got, line])
  // 改好台词再载入
  writeFileSync(ks, orig.replace('你还没回去吗？', '这一句是在外面改的。'))
  await eng.tjs('KAGDebugRestart(); return 0;')
  await sleep(1500)
  await eng.shot(join(shots, 'source-play.png'))
} catch (e) { ok('运行源码工程', false, e) } finally {
  writeFileSync(ks, orig)
  await eng.tjs('System.exit(); return 0;', 1500).catch(() => {})
  await sleep(500)
  await eng.stop()
}
// “检查剧本”任务：写错一行，不开窗口就能查出来
writeFileSync(ks, orig.replace('[小雪 微笑 居中]', '[小雪 微笑'))
const check = spawnSync('cmd.exe', ['/c', join(root, '运行游戏.bat'), '-scncompile=all'], { encoding: 'utf8', timeout: 30000 }).stdout
writeFileSync(ks, orig)
const hit = new RegExp(SCRIPT_ERROR, 'm').exec(check)
const want = orig.split('\n').findIndex((l) => l.startsWith('[小雪 微笑')) + 1
ok('检查剧本能指出写错的行', hit?.[1] === 'ch1.ks' && Number(hit[2]) === want, [hit?.[0], want])
ok('打包成功', (await packed) === 0 && packLog.includes('打包好了'), packLog.slice(-600))
const made = join(out, '放学后的天台 源码 2/release')
const game = readdirSync(made).find((f) => f.endsWith('-windows'))
ok('成品带着许可说明', !!game && ['kagex.txt', 'noto-sans-sc.txt'].every((f) => existsSync(join(made, game, 'licenses', f))), game)
if (game) {
  const e2 = new Engine(join(made, game, 'game.exe'), null, join(work, '源码记录 2'), { visible: true })
  try {
    await e2.until('启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage == "title.ks"')
    ok('打包后的游戏没有调试菜单', (await e2.tjs('return +kag.debugMenu.visible;')) === '0')
    await e2.tjs(`KAGPlaytest.start(%[ storage:'ch1.ks', label:'*s_aaaa', choices:[0], until:'title.ks', stuck:8000, timeout:40000 ]); return 1;`)
    await e2.until('通关', 'KAGPlaytest.status != "running"', 45000)
    ok('打包后的游戏能玩到结尾', (await e2.tjs('return KAGPlaytest.report();')).startsWith('done'))
  } catch (e) { ok('打包后的游戏能玩', false, e) } finally { await e2.stop() }
}
console.log(bad ? `${bad} 处不通过` : '全部通过')
process.exit(bad ? 1 : 0)
