// 用本机的 VS Code 打开导出的源码工程：装剧本扩展、看高亮和提示、运行、错误进“问题”面板。用单独的数据文件夹，不碰用户自己的 VS Code。
// 用法：node spike/try-vscode.ts <源码工程文件夹>
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron } from 'playwright-core'
import { shots, work } from './app.ts'
const dir = resolve(process.argv[2])
const home = join(work, 'vscode')
rmSync(home, { recursive: true, force: true })
mkdirSync(join(home, 'data/User'), { recursive: true })
mkdirSync(shots, { recursive: true })
writeFileSync(join(home, 'data/User/settings.json'), JSON.stringify({ 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoUpdate': false, 'chat.disableAIFeatures': true, 'window.dialogStyle': 'custom' }))
const env = { ...process.env, SDL_AUDIO_DRIVER: 'dummy' } as Record<string, string>
for (const k of Object.keys(env)) if (/^(ELECTRON_RUN_AS_NODE|VSCODE_|NoDefaultCurrentDirectoryInExePath)/.test(k)) delete env[k]
const app = await _electron.launch({ executablePath: join(process.env.LOCALAPPDATA!, 'Programs/Microsoft VS Code/Code.exe'), args: [`--user-data-dir=${join(home, 'data')}`, `--extensions-dir=${join(home, 'ext')}`, '--skip-release-notes', '--disable-gpu-sandbox', dir], env })
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const page = await app.firstWindow()
await page.setViewportSize({ width: 1500, height: 950 }).catch(() => {})
const wait = (ms: number) => page.waitForTimeout(ms)
const shot = (n: string) => page.screenshot({ path: join(shots, `vscode-${n}.png`) })
const palette = async (s: string) => { await page.keyboard.press('Control+Shift+P'); await wait(400); await page.keyboard.insertText(s); await wait(900); await page.keyboard.press('Enter'); await wait(700) }
const open = async (f: string) => { await page.keyboard.press('Control+P'); await wait(400); await page.keyboard.insertText(f); await page.locator('.quick-input-list .monaco-list-row', { hasText: f }).first().waitFor({ timeout: 15000 }); await wait(300); await page.keyboard.press('Enter'); await wait(1200) }
const ks = join(dir, 'data/scenario/ch1.ks')
const orig = readFileSync(ks, 'utf8')
try {
  await page.waitForSelector('.monaco-workbench', { timeout: 40000 })
  await wait(2500)
  const trust = async () => {
    const b = page.locator('.monaco-dialog-box .monaco-button', { hasText: /Yes|Trust|是|信任/ }).first()
    if (await b.count()) await b.click()
  }
  await trust()
  await wait(3000)
  await shot('1-open')
  ok('打开就看到 README', (await page.locator('.tab', { hasText: 'README.md' }).count()) > 0)
  await page.locator('.notification-toast .monaco-button').first().waitFor({ timeout: 8000 }).catch(() => {})
  const install = page.locator('.notification-toast .monaco-button', { hasText: /^\s*(Install|安装)/ }).first()
  ok('右下角问要不要装推荐扩展', (await install.count()) > 0, await page.locator('.notifications-toasts').innerText().catch(() => ''))
  if (await install.count()) await install.click()
  await wait(1500)
  await trust()
  await wait(4000)
  await shot('2-install')
  await open('ch1.ks')
  await wait(1000)
  ok('剧本认出来是 KAG 剧本', (await page.locator('.statusbar').innerText()).includes('KAG 剧本'), await page.locator('.statusbar').innerText())
  const colors = await page.locator('.editor-instance .view-line span span').evaluateAll((l) => [...new Set(l.map((e) => getComputedStyle(e).color))])
  ok('剧本有颜色', colors.length >= 4, colors)
  await shot('3-script')
  // 提示
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('小雪')
  await page.keyboard.press('Control+Space')
  await wait(1200)
  const tips = await page.locator('.suggest-widget').innerText().catch(() => '')
  ok('输入角色名有提示，台词和上场各一条', tips.includes('小雪说话') && tips.includes('[小雪]'), tips)
  await shot('4-suggest')
  await page.keyboard.press('Escape')
  // 先打了括号再选，不能多出一层；台词中间打 [ 也有提示
  const last = async () => (await page.locator('.editor-instance .view-line').allInnerTexts()).map((x) => x.replaceAll('\u00a0', ' ')).findLast((x) => x.trim()) ?? ''
  const pickFirst = async (text: string) => {
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    await page.keyboard.type(text, { delay: 40 })
    await page.keyboard.press('Control+Space')
    await page.locator('.suggest-widget .monaco-list-row').first().waitFor({ timeout: 5000 }).catch(() => {})
    await wait(300)
    if (process.env.KRC_SHOW) console.log(text, '→', await last(), '|', (await page.locator('.suggest-widget').innerText()).replace(/\n/g, ' '))
    await page.keyboard.press('Tab')
    await wait(400)
    return last()
  }
  const enter = await pickFirst('[小雪')
  ok('先打 [ 再选，括号只有一层', enter === '[小雪 平静 居中]', enter)
  const say = await pickFirst('【小雪')
  ok('先打【再选，括号只有一层', say === '【小雪】', say)
  await shot('4-pick')
  const mid = await pickFirst('我想[停顿')
  ok('台词中间也能插入', mid === '我想[停顿]', mid)
  await page.keyboard.press('Escape')
  await palette('File: Revert File')
  // 一处写错、一处用了没有的表情
  writeFileSync(ks, orig.replace('[小雪 微笑 居中]', '[小雪 微笑'))
  const ks2 = ks.replace('ch1.ks', 'ch2.ks')
  const orig2 = readFileSync(ks2, 'utf8')
  writeFileSync(ks2, orig2.replace(/\[initscene\](\r?\n)/, '[initscene]$1[小雪 没这表情]$1'))
  await page.locator('.menubar-menu-button', { hasText: 'Terminal' }).click()
  await wait(400)
  await page.locator('.monaco-menu .action-label', { hasText: /^Run Task/ }).click()
  await page.locator('.quick-input-list .monaco-list-row', { hasText: '检查剧本' }).first().waitFor({ timeout: 15000 })
  await page.keyboard.insertText('检查剧本')
  await wait(500)
  await page.keyboard.press('Enter')
  const problems = () => page.locator('.statusbar-item[id="status.problems"]').innerText()
  for (let i = 0; i < 40 && !/[1-9]/.test(await problems()); i++) await wait(300)
  ok('“检查剧本”把写错的行列进“问题”', /[1-9]/.test(await problems()), await problems())
  await page.locator('.statusbar-item[id="status.problems"]').click()
  await wait(700)
  const marks = () => page.locator('.markers-panel').innerText().catch(() => '')
  for (let i = 0; i < 20 && !(await marks()).includes('ch2.ks'); i++) await wait(300)
  const list = await marks()
  ok('指到 ch1.ks 第 4 行', list.includes('ch1.ks') && list.includes('Ln 4'), list)
  ok('没有的表情也列出来', list.includes('ch2.ks') && list.includes('没这表情'), list)
  await shot('5-check')
  writeFileSync(ks, orig)
  writeFileSync(ks2, orig2)
  await palette('Tasks: Run Build Task')
  const running = () => execFileSync('powershell.exe', ['-NoProfile', '-Command', `@(Get-Process krkrz -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq '${join(dir, 'engine/krkrz.exe').replaceAll("'", "''")}' -and $_.MainWindowTitle }) | ForEach-Object { $_.Id }`], { encoding: 'utf8' }).trim()
  let pid = ''
  for (let i = 0; i < 12 && !(pid = running()); i++) await wait(700)
  ok('Ctrl+Shift+B 能把游戏跑起来', !!pid)
  await wait(1500)
  await shot('6-run')
  if (pid) process.kill(Number(pid.split(/\s/)[0]))
  await wait(1500)
  await page.locator('.tab', { hasText: 'ch1.ks' }).click()
  await page.keyboard.press('F5')
  pid = ''
  for (let i = 0; i < 14 && !(pid = running()); i++) await wait(700)
  ok('F5 也能把游戏跑起来', !!pid)
  await shot('7-f5')
  if (pid) process.kill(Number(pid.split(/\s/)[0]))
} catch (e) { ok('流程', false, e); await shot('9-fail') } finally {
  writeFileSync(ks, orig)
  console.log(bad ? `${bad} 处不通过` : '全部通过')
  if (!process.argv[3]) await app.close()
}
