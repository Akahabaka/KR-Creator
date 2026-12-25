// 新作品里加入现成角色栞（软件没带她的立绘时就新建一个），再加一个没有立绘的角色。用法：node spike/try-app10.ts [exe]
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const root = join(works, '栞的故事')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const saved = async () => { await page.waitForTimeout(500); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }); await page.waitForTimeout(300) }
const proj = () => JSON.parse(readFileSync(join(root, 'project.krc.json'), 'utf8'))
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('栞的故事')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  await page.locator('.nav', { hasText: '角色' }).click()
  await page.waitForTimeout(300)
  await shot('100-empty')
  const sample = await page.getByRole('button', { name: '先用栞' }).count()
  if (sample) await page.getByRole('button', { name: '先用栞' }).click()
  else {
    ok('没带立绘就不提现成角色', !(await page.locator('.no-role').innerText()).includes('现成'))
    await page.locator('button', { hasText: '新角色' }).first().click()
    await page.waitForTimeout(150)
    await page.keyboard.insertText('栞')
    await page.keyboard.press('Enter')
  }
  await page.waitForSelector('.face-grid')
  await saved()
  await shot('101-shiori')
  const c = proj().characters[0]
  if (sample) ok('栞有两张立绘', c.name === '栞' && c.faces.map((f: any) => f.name).join() === '水手服,冬装' && c.faces.every((f: any) => existsSync(join(root, 'originals', f.original))), JSON.stringify(c))
  await page.locator('.list button', { hasText: '新角色' }).click()
  await page.waitForTimeout(150)
  await page.keyboard.insertText('阿树')
  await page.keyboard.press('Enter')
  await saved()
  await shot('102-other')
  ok('另一个角色有占位图', existsSync(join(root, `data/fgimage/${proj().characters[1].id}_0_f01.png`)))
  // 在剧本里让栞出场
  await page.locator('.nav', { hasText: '剧本' }).click()
  await page.waitForTimeout(300)
  await page.locator('.line .say').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(100)
  await page.keyboard.type('/')
  await page.keyboard.insertText('立绘')
  await page.waitForTimeout(250)
  await shot('103-slash')
  await page.keyboard.press('Enter')
  await saved()
  await shot('104-card')
  const ks = readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8')
  ok('插入的指令用栞的表情', (sample ? /\[栞 水手服/ : /\[栞 平静/).test(ks), ks)
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('10-fail')
} finally {
  await app.close()
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
}
