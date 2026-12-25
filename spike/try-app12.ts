// 照新作者的顺序走：第二场自动接上、没接上时能一键接、数值名、当场加背景、收尾前面接着写、把立绘拖进空的角色页。用法：node spike/try-app12.ts [exe]
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, roleImage, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
page.setDefaultTimeout(8000)
const root = join(works, '新作者')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const saved = async () => { await page.waitForTimeout(400); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }); await page.waitForTimeout(200) }
const ks = () => readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8')
const proj = () => JSON.parse(readFileSync(join(root, 'project.krc.json'), 'utf8'))
const type = async (t: string) => { await page.keyboard.insertText(t); await page.waitForTimeout(120) }
const nav = async (t: string) => { await page.locator('.nav', { hasText: t }).click(); await page.waitForTimeout(250) }
const newScene = async (title: string) => {
  await page.getByTitle('章节操作').first().click()
  await page.getByRole('button', { name: '新场景' }).last().click()
  await page.waitForTimeout(150)
  await type(title)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('新作者')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  // 空的角色页：把立绘拖进来
  const art = join(work, '拖放')
  mkdirSync(art, { recursive: true })
  roleImage(join(art, '小雨_微笑.png'))
  await nav('角色')
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'pick'; document.body.append(i) })
  await page.setInputFiles('#pick', join(art, '小雨_微笑.png'))
  await page.evaluate(() => {
    const f = document.querySelector<HTMLInputElement>('#pick')!
    const d = new DataTransfer()
    d.items.add(f.files![0])
    document.querySelector('.no-role')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d }))
  })
  await page.waitForSelector('.face-grid')
  await saved()
  await shot('120-drop')
  const c = proj().characters[0]
  ok('拖进立绘就建好角色', c?.name === '小雨' && !!c.faces.find((f: any) => f.name === '微笑')?.original, JSON.stringify(c))
  // 第二场
  await nav('剧本')
  await newScene('第二场')
  await shot('121-second')
  ok('提示接在开场后面', (await page.locator('.toasts > div', { hasText: '已接在“开场”后面' }).count()) === 1)
  ok('没有“玩不到”的提醒', (await page.locator('.notice.lost').count()) === 0)
  await type('这里是第二场。')
  await saved()
  ok('开场接到第二场，不带提示句', /\[jump target=\*s_/.test(ks()) && /这里是第二场。/.test(ks()) && !ks().includes('在这里写下'), ks())
  // 不接：出现提醒，一键再接上
  await page.locator('.toasts button', { hasText: '不用接' }).click()
  await page.waitForTimeout(300)
  await shot('122-lost')
  ok('没接上时上方有提醒', (await page.locator('.notice.lost').count()) === 1)
  await page.locator('.topbar button', { hasText: '导出' }).click()
  await page.waitForTimeout(300)
  await shot('123-export')
  ok('导出前也会说', (await page.locator('.dialog').textContent())!.includes('有 1 场还没接进故事'))
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  await page.locator('.notice.lost button', { hasText: '接在“开场”后面' }).click()
  await page.waitForTimeout(300)
  ok('一键接上', (await page.locator('.notice.lost').count()) === 0)
  // 页脚当场接下一场
  await page.locator('.foot-next select').selectOption({ label: '＋ 新场景…' })
  await page.waitForTimeout(150)
  await type('第三场')
  await page.keyboard.press('Enter')
  await saved()
  ok('页脚能接着去新的一场', (await page.locator('.foot-next button', { hasText: '打开这一场' }).count()) === 1 && (ks().match(/\[jump target/g) ?? []).length === 2, ks())
  // 收尾不占稿纸，直接写就在它前面
  await page.locator('.foot-next button', { hasText: '打开这一场' }).click()
  await page.waitForTimeout(400)
  await page.locator('.script .line').first().click()
  await type('尾声。')
  await saved()
  ok('写的内容在收尾前面', ks().indexOf('尾声。') > 0 && ks().indexOf('尾声。') < ks().lastIndexOf('[结束作品]'), ks())
  // 背景：第一次建教室，第二次在卡片里当场加天台
  await page.locator('.insert-bar button', { hasText: '背景' }).click()
  await page.waitForTimeout(200)
  await type('教室')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  await shot('124-bg')
  await page.locator('.form .chips button', { hasText: '新背景' }).click()
  await page.waitForTimeout(200)
  await type('天台')
  await page.keyboard.press('Enter')
  await saved()
  await shot('125-bg2')
  ok('卡片里当场加背景', /\[天台 白天/.test(ks()) && proj().backgrounds.length === 2, ks())
  // 数值名
  await nav('数值')
  await page.locator('main button', { hasText: '经历' }).first().click()
  await page.waitForTimeout(200)
  await type('去过天台？')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(150)
  await shot('126-value')
  ok('数值名不能带标点', (await page.locator('.dialog').textContent())!.includes('只能用文字、数字和下划线'))
  await page.keyboard.press('Escape')
  // 体检：点“还缺立绘”之外的素材问题，直达那一栏
  await page.locator('.topbar button', { hasText: '体检' }).click()
  await page.waitForTimeout(300)
  await shot('127-check')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('12-fail')
} finally {
  await app.close()
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
}
