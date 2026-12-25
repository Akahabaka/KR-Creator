// 界面进程崩溃后，软件自己重新载入，并回到刚才的作品。用法：node spike/try-app14.ts [exe]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, shots } from './app.ts'
const { app, page, logs } = await launch({ fresh: true, exe: process.argv[2] })
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
/** 崩溃以后 playwright 的 page 就不能用了，改从主进程问界面。 */
const ask = (js: string) => app.evaluate(({ BrowserWindow }, js) => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(js) as Promise<string>, js)
const crash = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer())
const until = async (js: string) => {
  for (let i = 0; i < 100; i++) {
    if (await ask(js).catch(() => '')) return true
    await new Promise((r) => setTimeout(r, 200))
  }
  return false
}
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('崩溃试验')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.locator('.line .say').first().click()
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText('这句话不能丢。')
  await page.waitForTimeout(500)
  await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 })
  await crash()
  ok('自动回到刚才的作品', await until(`document.querySelector('.script')?.innerText.includes('这句话不能丢。') ? 'y' : ''`), await ask('document.body.innerText').catch(String))
  ok('说明了发生什么', await until(`document.querySelector('.toasts')?.innerText.includes('已经重新打开') ? 'y' : ''`))
  writeFileSync(join(shots, 'app-140-recover.png'), Buffer.from(await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')), 'base64'))
  ok('主进程记下了原因', logs.some((l) => l.includes('界面进程退出')), logs.join('\n'))
} catch (e) {
  bad++
  console.log('失败', e)
} finally {
  await app.close().catch(() => {})
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  process.exit(0)
}
