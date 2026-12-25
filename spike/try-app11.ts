// 不先建角色，直接写“老师：……”：提示、Tab 新建、Esc 不再提示、体检提醒、从角色页新建后一起认出来。用法：node spike/try-app11.ts [exe]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const root = join(works, '陌生人')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const saved = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }); await page.waitForTimeout(200) }
const ks = () => readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8')
const names = () => JSON.parse(readFileSync(join(root, 'project.krc.json'), 'utf8')).characters.map((c: any) => c.name).join()
const hint = page.locator('.stranger')
const type = async (t: string) => { await page.keyboard.insertText(t); await page.waitForTimeout(150) }
const line = async () => { await page.keyboard.press('Enter'); await page.waitForTimeout(80) }
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('陌生人')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.locator('.line .say').first().click()
  await page.keyboard.press('Control+a')
  await type('铃声响了。')
  await line()
  await type('老师：')
  await type('上课了。')
  ok('提示新建老师', (await hint.count()) === 1 && (await hint.textContent())!.includes('新建角色“老师”'), String(await hint.count()))
  await shot('110-hint')
  // 不理会，接着写第二句，再按 Tab
  await line()
  ok('换行后提示消失', (await hint.count()) === 0)
  await type('老师：')
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
  await type('坐好。')
  await saved()
  await shot('111-made')
  ok('两句都归老师', /【老师】上课了。/.test(ks()) && /【老师】坐好。/.test(ks()) && names() === '老师', ks() + names())
  // 已登记的名字照旧自动转换，不留提示
  await line()
  await type('老师：')
  await page.waitForTimeout(200)
  ok('已有的名字直接转换', (await hint.count()) === 0 && (await page.locator('.line', { hasText: '老师' }).count()) === 3)
  await type('翻开书。')
  await line()
  // 说不是人名
  await type('纸条：')
  ok('纸条也会问', (await hint.count()) === 1)
  await page.keyboard.press('Escape')
  await type('放学别走')
  ok('按 Esc 后不再问', (await hint.count()) === 0)
  await line()
  await type('阿树：谁写的？')
  await line()
  await type('阿树：是你吗？')
  await line()
  await type('她轻轻地说：不是')
  ok('普通句子不问', (await hint.count()) === 0)
  await saved()
  // 从角色页新建，之前写的也认出来
  await page.locator('.nav', { hasText: '角色' }).click()
  await page.locator('.list button', { hasText: '新角色' }).click()
  await page.waitForTimeout(150)
  await type('阿树')
  await page.keyboard.press('Enter')
  await saved()
  ok('角色页新建后一起认出来', (ks().match(/【阿树】/g) ?? []).length === 2, ks())
  // 撤销能退回去
  await page.locator('.nav', { hasText: '剧本' }).click()
  await page.waitForTimeout(300)
  await shot('112-after')
  await page.keyboard.press('Control+z')
  await saved()
  ok('撤销一次，角色和台词一起退回', names() === '老师' && !ks().includes('【阿树】'), names() + ks())
  await page.locator('.topbar button', { hasText: '体检' }).click()
  await page.waitForTimeout(400)
  await shot('113-check')
  const text = (await page.locator('.dialog').textContent())!
  ok('说过不是人名的不再提醒', !text.includes('纸条'), text)
  ok('体检提醒阿树还是旁白', text.includes('“阿树：”开头的这句还是旁白'), text)
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('11-fail')
} finally {
  await app.close()
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
}
