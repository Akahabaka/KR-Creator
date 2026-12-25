// MP3 转换，并让引擎真的播放它；角色、背景真实素材在引擎里显示。
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const root = join(works, '样例')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const M = (f: string) => join(work, '素材', f)
const drop = async (sel: string, files: string[]) => {
  const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  for (const t of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type: t, x: b.x + b.width / 2, y: b.y + b.height / 2, data: { items: [], files, dragOperationsMask: 1 } })
  await page.waitForTimeout(1200)
}
try {
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.locator('.nav', { hasText: '素材' }).click()
  await page.getByRole('radio', { name: '音乐' }).click()
  const t = Date.now()
  await drop('.sounds', [M('夏日 片头曲.mp3')])
  await page.waitForSelector('.sound', { timeout: 20000 })
  console.log('转换用时', Date.now() - t)
  ok('MP3 转成 OPUS', existsSync(join(root, 'data/bgm/夏日_片头曲.opus')))
  copyFileSync(join(root, 'data/bgm/夏日_片头曲.opus'), join(work, 'out.opus'))
  await page.getByRole('radio', { name: '音效' }).click()
  await drop('.sounds', [M('叮.m4a')])
  await page.waitForTimeout(500)
  ok('M4A 音效', (await page.locator('.sound').allInnerTexts()).join().includes('叮'))
  // 在剧本里用上，播一下
  await page.locator('.outline .scene').first().dblclick()
  await page.waitForTimeout(500)
  await page.locator('.line', { hasText: '你还没回去' }).locator('.say').click()
  await page.keyboard.press('Home'); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp')
  await page.keyboard.type('/'); await page.keyboard.insertText('夏日'); await page.waitForTimeout(200)
  await page.keyboard.press('Enter'); await page.waitForTimeout(200); await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  ok('音乐进了剧本', readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8').includes('[bgm play="夏日_片头曲"]') || readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8').includes('[bgm play=夏日_片头曲]'), readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8').slice(0, 300))
  await page.locator('.line', { hasText: '风吹起了窗帘' }).locator('.say').click()
  await page.keyboard.press('F5')
  await page.waitForSelector('.line.playing', { timeout: 40000 })
  await page.waitForTimeout(1500)
  const log = readFileSync(join(root, '.krc/preview/engine.log'), 'utf8')
  ok('引擎播放没报错', !/error|cannot|未找到/i.test(log.split('\n').filter((l) => /片头曲|opus|sound|wave/i.test(l)).join('\n')), log.split('\n').filter((l) => /片头曲|opus/i.test(l)).join('\n'))
  console.log(log.split('\n').filter((l) => /片头曲/.test(l)).slice(0, 5).join('\n'))
  ok('没有错误提示', await page.locator('.toasts .bad').count() === 0, await page.locator('.toasts').innerText())
  await shot('70-bgm')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
