// 点行播放、边写边播、从头玩、停止。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const type = async (s: string) => { await page.keyboard.insertText(s); await page.waitForTimeout(40) }
const key = async (k: string, wait = 80) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const state = () => page.evaluate(() => (window as any).__state?.())
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('放学后的天台')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.waitForTimeout(400)
  await page.locator('.nav', { hasText: '角色' }).click()
  await page.getByRole('button', { name: '新角色' }).click()
  await type('小雪'); await key('Enter', 200)
  await page.locator('.nav', { hasText: '剧本' }).click()
  await page.waitForTimeout(300)
  await page.locator('.line .say').first().click({ clickCount: 3 })
  await type('放学的铃声响过很久了。')
  for (const s of ['小雪：你还没回去吗？', '小雪：风有点大。', '小雪：再待一会儿吧。']) {
    await key('Enter')
    await type(s.slice(0, 3)); await type(s.slice(3))
  }
  await page.locator('.line', { hasText: '风有点大' }).locator('.say').click()
  let t = Date.now()
  await page.getByRole('button', { name: '播放', exact: true }).click()
  await page.waitForSelector('.line.playing', { timeout: 40000 })
  console.log('首次播放', Date.now() - t, 'ms；播到：', await page.locator('.line.playing').innerText())
  await page.waitForTimeout(1500)
  await shot('30-playing')
  // 改一句马上再播
  await page.locator('.line', { hasText: '再待一会儿吧' }).locator('.say').click()
  await key('End')
  await type('太阳要下山了。')
  t = Date.now()
  await key('F5', 0)
  await page.waitForFunction(() => document.querySelector('.line.playing')?.textContent?.includes('太阳'), undefined, { timeout: 15000 })
  console.log('改完再播', Date.now() - t, 'ms；播到：', await page.locator('.line.playing').innerText())
  // 行工具上的播放
  await page.locator('.line', { hasText: '你还没回去' }).hover()
  await page.waitForTimeout(100)
  t = Date.now()
  await page.locator('.row-tools button').first().click()
  await page.waitForFunction(() => document.querySelector('.line.playing')?.textContent?.includes('你还没'), undefined, { timeout: 15000 })
  console.log('点行播放', Date.now() - t, 'ms')
  await page.getByRole('button', { name: '从头玩' }).click()
  await page.waitForTimeout(2500)
  console.log('从头玩时高亮：', await page.locator('.line.playing').count())
  await shot('31-title')
  await page.getByTitle('关掉预览').first().click()
  await page.waitForTimeout(1200)
  console.log('停止后按钮：', await page.getByTitle('关掉预览').count())
  t = Date.now()
  await key('F5', 0)
  await page.waitForSelector('.line.playing', { timeout: 40000 })
  console.log('再次启动', Date.now() - t, 'ms')
} catch (e) {
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security')).join('\n'))
  const d = join(works, '放学后的天台/.krc/preview')
  if (existsSync(d)) console.log(readdirSync(d, { recursive: true }).filter((f) => /log|err/i.test(String(f))).join(' '))
  await app.close()
}
