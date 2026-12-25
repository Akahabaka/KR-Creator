// 源码 ↔ 剧本互改、撤销、外部改动。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const file = join(works, '样例/data/scenario/ch1.ks')
const ks = () => readFileSync(file, 'utf8')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const type = async (s: string) => { await page.keyboard.insertText(s); await page.waitForTimeout(40) }
const key = async (k: string, wait = 80) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
try {
  const orig = ks()
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.waitForTimeout(900)
  await shot('50-graph')
  ok('打开不改文件', ks() === orig)
  await page.locator('.outline .scene').first().dblclick()
  await page.getByRole('button', { name: '高级' }).click()
  await page.waitForTimeout(500)
  // 剧本 → 源码
  await page.locator('.line', { hasText: '风吹起了窗帘' }).locator('.say').click()
  await key('End')
  await type('很轻。')
  await page.waitForTimeout(100)
  ok('剧本改动出现在源码', (await page.locator('.cm-content').innerText()).includes('风吹起了窗帘。很轻。'))
  await page.waitForTimeout(1000)
  ok('文件里只变了一句', ks() === orig.replace('风吹起了窗帘。', '风吹起了窗帘。很轻。'), ks())
  // 源码 → 剧本
  await page.locator('.cm-line', { hasText: '风吹起了窗帘' }).click()
  await key('End')
  await type('\n【小雪】源码里加的一句。')
  await page.waitForTimeout(150)
  ok('源码改动出现在剧本', await page.locator('.line', { hasText: '源码里加的一句' }).count() === 1)
  ok('说话人认出来了', (await page.locator('.line', { hasText: '源码里加的一句' }).locator('.who').innerText()).trim() === '小雪')
  await shot('51-both')
  // 不认识的内容
  await type('\n[unknowncmd a=1 b="x y"]')
  await type('\n[iscript]\nf.x = 1;\n[endscript]')
  await page.waitForTimeout(1100)
  ok('脚本变成代码卡片', await page.locator('.code').count() === 1)
  ok('不认识的指令逐字保留', ks().replaceAll('\r', '').includes('[unknowncmd a=1 b="x y"]\n[iscript]\nf.x = 1;\n[endscript]'), ks())
  await shot('52-code')
  // 撤销到底
  for (let i = 0; i < 14; i++) await key('Control+z', 30)
  await page.waitForTimeout(1100)
  ok('撤销到底和原文件一字不差', ks() === orig, ks())
  ok('撤销按钮变灰', await page.getByTitle('撤销（Ctrl+Z）').isDisabled())
  for (let i = 0; i < 14; i++) await key('Control+y', 30)
  await page.waitForTimeout(1100)
  ok('重做回来', ks().includes('[endscript]'))
  // 补全
  await page.locator('.cm-line', { hasText: '源码里加的一句' }).click()
  await key('End')
  await page.keyboard.type('\n[小', { delay: 30 })
  await page.waitForTimeout(500)
  await shot('53-complete')
  ok('补全列出角色', (await page.locator('.cm-tooltip-autocomplete').innerText().catch(() => '')).includes('小雪'))
  await key('Escape')
  await key('Backspace'); await key('Backspace'); await key('Backspace')
  // 外部改动
  await page.waitForTimeout(1000)
  writeFileSync(file, ks().replace('源码里加的一句', '外面改的一句'))
  await page.evaluate(() => dispatchEvent(new Event('focus')))
  await page.waitForTimeout(400)
  ok('外部改动自动换上', await page.locator('.line', { hasText: '外面改的一句' }).count() === 1)
  // 手册插入
  await page.locator('.line', { hasText: '外面改的一句' }).locator('.say').click()
  await page.locator('.handbook .search input').fill('震')
  await page.waitForTimeout(100)
  await page.locator('.handbook article', { hasText: '画面震动' }).first().getByRole('button', { name: '插入' }).click()
  await page.waitForTimeout(200)
  ok('手册能插入', (await page.locator('.cm-content').innerText()).includes('[画面震动]'))
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
