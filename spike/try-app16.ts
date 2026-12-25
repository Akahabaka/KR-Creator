// 抽查发现的几处：插在一句前面、斜杠错字、选项后不误接、重名、带着错误导出、导出的游戏窗口在屏幕里。用法：node spike/try-app16.ts [exe]
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const dir = join(works, '抽查')
const ks = () => readFileSync(join(dir, 'data/scenario/ch1.ks'), 'utf8').replaceAll('\r', '')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const key = async (k: string, wait = 120) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const type = async (s: string) => { await page.keyboard.insertText(s); await page.waitForTimeout(120) }
const saved = async () => { await page.waitForTimeout(700); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }) }
const create = async () => { await page.getByPlaceholder('比如：放学后的天台').fill('抽查'); await key('Enter') }
try {
  await create()
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.locator('.line .say').first().click()
  await key('Control+A')
  await type('第一句。')
  await key('Enter')
  await type('你还没回去吗？')
  // 光标停在句首，用菜单插背景
  await key('Home')
  await page.keyboard.type('/')
  await type('黑屏')
  await shot('160-slash')
  await key('Escape')
  for (let i = 0; i < 3; i++) await key('Backspace', 40)
  await page.keyboard.type('/')
  await type('等待')
  await key('Enter', 400)
  await key('Escape')
  await saved()
  ok('停在句首时插在这一句前面', /第一句。\n\[wait[^\]]*\]\n你还没回去吗？/.test(ks()), ks())
  // 打错字
  await page.locator('.line', { hasText: '你还没回去吗？' }).locator('.say').click()
  await key('End')
  await key('Enter')
  await page.keyboard.type('/')
  await type('北京')
  const lines = await page.locator('.script .line').count()
  await key('Enter')
  ok('找不到时回车不留成台词', (await page.locator('.script .line').count()) === lines && (await page.locator('.popover, .slash').filter({ hasText: '没有找到' }).count()) > 0)
  await shot('161-typo')
  for (let i = 0; i < 3; i++) await key('Backspace', 40)
  // 选项收尾，再建新场景
  await page.keyboard.type('/')
  await type('选项')
  await key('Enter', 400)
  await key('Escape')
  await saved()
  await page.getByTitle('章节操作').first().click()
  await page.getByRole('button', { name: '新场景' }).last().click()
  await page.waitForTimeout(150)
  await type('第二场')
  await key('Enter', 600)
  await saved()
  ok('选项后面不会接上新场景', !/\[select\][\s\S]*?\[jump/.test(ks().split('|第二场')[0]) && (await page.locator('.toasts > div', { hasText: '已接在' }).count()) === 0, ks())
  await page.locator('.line .say').first().click()
  await page.getByRole('button', { name: '背景', exact: true }).first().click()
  await page.waitForTimeout(300)
  if (await page.locator('.dialog input').count()) { await type('教室'); await key('Enter', 500) }
  await key('Escape')
  await saved()
  // 带着错误导出
  await page.locator('.topbar button', { hasText: '导出' }).click()
  await page.waitForTimeout(400)
  await shot('162-export')
  const before = await page.locator('.dialog').innerText()
  ok('导出前说有错', before.includes('会让游戏出错'), before)
  ok('导出前说还有占位图', before.includes('还有占位图') && before.includes('教室'), before)
  await page.locator('.dialog footer .btn.main').click()
  await page.waitForFunction(() => /导出好了|打包工具|报错/.test(document.querySelector('.dialog')?.textContent ?? ''), undefined, { timeout: 150000 })
  await shot('163-done')
  const after = await page.locator('.dialog').innerText()
  ok('导出后仍提醒没改的错', after.includes('导出好了') && after.includes('会让游戏出错没有改'), after)
  await key('Escape', 300)
  // 重名
  await page.getByRole('button', { name: '返回' }).or(page.locator('.topbar button').first()).first().click()
  await page.waitForSelector('.home-new')
  await create()
  await page.waitForTimeout(800)
  await shot('164-same')
  ok('重名说得明白', (await page.locator('body').innerText()).includes('已经有一部叫“抽查”的作品了'), await page.locator('body').innerText())
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail16').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  await app.close()
}
const out = existsSync(join(dir, '导出')) ? readdirSync(join(dir, '导出')).find((f) => !f.endsWith('.zip')) : undefined
if (out) {
  const r = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolve(import.meta.dirname, 'win-rect.ps1'), join(dir, '导出', out, '抽查.exe')], { encoding: 'utf8', env: { ...process.env, SDL_AUDIO_DRIVER: 'dummy' } })
  ok('导出的游戏窗口整个在屏幕里', r.includes('通过 窗口整个在屏幕里') && !r.includes('不通过'), r)
} else ok('导出文件夹还在', false)
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
process.exit(bad ? 1 : 0)
