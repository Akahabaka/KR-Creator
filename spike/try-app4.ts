// 打开完整样例：故事图、源码、手册、各面板。
import { launch } from './app.ts'
const { app, page, logs, shot } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
try {
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.waitForTimeout(1500)
  await shot('40-graph')
  await page.locator('.outline .scene').first().dblclick()
  await page.waitForTimeout(800)
  await shot('41-script')
  await page.getByRole('button', { name: '高级' }).click()
  await page.waitForTimeout(600)
  await page.locator('.cm-line', { hasText: 'trans' }).first().click()
  await page.waitForTimeout(700)
  await shot('42-advanced')
  for (const n of ['角色', '素材', '数值']) {
    await page.locator('.nav', { hasText: n }).click()
    await page.waitForTimeout(900)
    await shot(`43-${n}`)
  }
  await page.getByRole('button', { name: '体检' }).click()
  await page.waitForTimeout(300)
  await shot('44-check')
} catch (e) {
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security')).join('\n'))
  await app.close()
}
