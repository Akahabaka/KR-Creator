// 软件界面明暗两套配色，把主要页面各拍一遍，拼成两张图用 montage.py。用法：node spike/shots-look.ts [exe]
import { launch } from './app.ts'
const { app, page, logs, shot } = await launch({ fresh: true, copy: '作品 kagex', exe: process.argv[2], size: [1600, 1000] })
const wait = (ms: number) => page.waitForTimeout(ms)
const nav = async (t: string) => { await page.locator('.nav', { hasText: t }).click(); await wait(500) }
try {
  await page.waitForSelector('.recent')
  for (const dark of [false, true]) {
    const n = dark ? 'dark' : 'light'
    await page.evaluate((d) => localStorage.setItem('dark', d ? '1' : '0'), dark)
    await page.reload()
    await page.waitForSelector('.recent')
    await wait(400)
    await shot(`look-${n}-0-home`)
    await page.locator('.recent button').first().click()
    await page.waitForSelector('.studio', { timeout: 60000 })
    await wait(1200)
    await shot(`look-${n}-1-graph`)
    await page.locator('.outline .scene').first().dblclick()
    await wait(900)
    await page.locator('.script .line .say').nth(1).click()
    await wait(500)
    await shot(`look-${n}-2-script`)
    await page.locator('.script .card').first().click()
    await wait(500)
    await shot(`look-${n}-3-form`)
    await page.keyboard.press('Escape')
    await page.locator('.topbar button', { hasText: '高级' }).click()
    await wait(800)
    await shot(`look-${n}-4-source`)
    await page.locator('.topbar button', { hasText: '高级' }).click()
    await nav('角色')
    await shot(`look-${n}-5-roles`)
    await nav('素材')
    await shot(`look-${n}-6-assets`)
    await nav('外观')
    await shot(`look-${n}-7-look`)
    await page.locator('.topbar button', { hasText: '导出' }).click()
    await wait(500)
    await shot(`look-${n}-8-export`)
    await page.keyboard.press('Escape')
    await wait(200)
    await page.locator('.topbar button').first().click()
    await page.waitForSelector('.recent')
  }
} catch (e) { console.log(e) } finally {
  console.log(logs.filter((l) => !/404/.test(l)).slice(0, 8))
  await app.close()
}
