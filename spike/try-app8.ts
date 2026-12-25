// 换外观、导出、深色模式、小窗口、错误体检。
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 kagex', exe: process.argv[2] })
const root = join(works, '样例')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const idle = () => page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 })
try {
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.locator('.nav', { hasText: '外观' }).click()
  await page.waitForTimeout(500)
  for (const n of ['清新校园', '深色悬疑', 'KAGEX 示例', '素颜']) {
    const t = Date.now()
    await page.locator('.themes button', { hasText: n }).click()
    await page.waitForTimeout(300)
    await idle()
    console.log(n, Date.now() - t, 'ms')
    await page.waitForTimeout(700)
    for (const v of ['标题画面', '对话框在下方', '对话框铺满']) {
      await page.locator('.look-side .segments button', { hasText: v }).click()
      await page.waitForTimeout(500)
      await shot(`80-${n}-${v}`)
    }
  }
  await page.locator('.look-form select').first().selectOption('夕阳下')
  await page.waitForTimeout(300); await idle(); await page.waitForTimeout(600)
  await shot('81-title')
  await page.locator('.look-form select').first().selectOption('')
  await page.waitForTimeout(300); await idle()
  // 造一个错误
  await page.locator('.outline .scene').first().dblclick()
  await page.waitForTimeout(400)
  await page.locator('.choice-text').first().fill('')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: '导出' }).click()
  await page.waitForTimeout(300)
  await shot('82-export')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(150)
  await page.locator('.choice-text').first().fill('一起走')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: '导出' }).click()
  await page.waitForTimeout(200)
  const t = Date.now()
  await page.locator('.dialog footer .btn.main').click()
  await page.waitForTimeout(4000)
  await shot('83-exporting')
  await page.waitForFunction(() => /导出好了|notice bad/.test(document.querySelector('.dialog')?.innerHTML ?? ''), undefined, { timeout: 150000 })
  console.log('导出用时', Date.now() - t)
  await shot('84-exported')
  ok('导出成功', (await page.locator('.dialog').innerText()).includes('导出好了'), await page.locator('.dialog').innerText())
  const out = existsSync(join(root, '导出')) ? readdirSync(join(root, '导出')) : []
  console.log(out.map((f) => `${f} ${statSync(join(root, '导出', f)).size}`).join('\n'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  // 深色
  await page.getByTitle('换成深色').click().catch(() => page.getByTitle('换成浅色').click())
  await page.getByRole('button', { name: '高级' }).click()
  await page.waitForTimeout(700)
  ok('标题栏跟着变深', await app.evaluate(({ nativeTheme, BrowserWindow }) => nativeTheme.shouldUseDarkColors && BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase() === '#121314'))
  await shot('85-dark-script')
  await page.locator('.nav', { hasText: '故事图' }).click()
  await page.waitForTimeout(700)
  await shot('86-dark-graph')
  await page.getByTitle('换成浅色').click()
  // 最小窗口
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1040, 640))
  await page.waitForTimeout(500)
  await page.locator('.nav', { hasText: '剧本' }).click()
  await page.waitForTimeout(500)
  await shot('87-small')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
