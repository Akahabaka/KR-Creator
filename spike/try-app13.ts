// 新建占位背景和占位 CG：素材页上怎么标，生成了哪几张图，插进剧本对不对。用法：node spike/try-app13.ts [exe]
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const root = join(works, '占位图')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const saved = async () => { await page.waitForTimeout(400); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }); await page.waitForTimeout(200) }
const proj = () => JSON.parse(readFileSync(join(root, 'project.krc.json'), 'utf8'))
const bg = (time: string) => join(root, `data/bgimage/${proj().backgrounds[0].id}_${time}.png`)
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('占位图')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.locator('.nav', { hasText: '素材' }).click()
  for (const [tab, tile, name] of [['背景', '新背景', '教室'], ['CG', '新 CG', '约定']]) {
    await page.locator('.page-head button', { hasText: tab }).click()
    await page.locator('.tile.add', { hasText: tile }).click()
    await page.waitForTimeout(150)
    await page.keyboard.insertText(name)
    await page.keyboard.press('Enter')
    await saved()
    await shot(`130-${name}`)
  }
  ok('白天和黄昏都有占位图，夜晚没有', existsSync(bg('day')) && existsSync(bg('eve')) && !existsSync(bg('ngt')))
  ok('CG 有占位图', existsSync(join(root, 'data/evimage/约定.png')))
  await page.locator('.page-head button', { hasText: '背景' }).click()
  const times = async () => (await page.locator('.times small').allInnerTexts()).join()
  ok('黄昏标着占位图，夜晚自动调色', (await times()) === '占位图,自动调色', await times())
  // 剧本里用上黄昏，马上播放：引擎这时才第一次启动
  await page.locator('.nav', { hasText: '剧本' }).click()
  await page.locator('.line .say').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.type('/')
  await page.keyboard.insertText('背景')
  await page.waitForTimeout(250)
  await page.keyboard.press('Enter')
  await saved()
  await shot('131-card')
  const ks = readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8')
  ok('插入了教室', /\[教室/.test(ks), ks)
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('13-fail')
} finally {
  await app.close()
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
}
