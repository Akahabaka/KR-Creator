import { launch } from './app.ts'
const { app, page, logs, shot } = await launch({ fresh: true, exe: process.argv[2] })
try {
  await page.waitForTimeout(800)
  await shot('01-home')
  await page.getByPlaceholder('比如：放学后的天台').fill('放学后的天台')
  const t = Date.now()
  await page.getByRole('button', { name: '新建作品' }).click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  console.log('新建用时', Date.now() - t)
  await page.waitForTimeout(900)
  await shot('02-first')
  for (const [i, n] of ['故事图', '剧本', '角色', '素材', '数值', '外观'].entries()) {
    await page.locator('.nav', { hasText: n }).click()
    await page.waitForTimeout(700)
    await shot(`03-${i}-${n}`)
  }
} catch (e) {
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.join('\n'))
  await app.close()
}
