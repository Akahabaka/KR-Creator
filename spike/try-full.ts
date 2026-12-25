// 用打包好的程序从零做一个有两个结局的短篇，再导出。用法：node spike/try-full.ts [exe]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, exe: process.argv[2] })
const root = join(works, '天台之约')
const ks = () => readFileSync(join(root, 'data/scenario/ch1.ks'), 'utf8').replaceAll('\r', '')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const key = async (k: string, wait = 80) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const type = async (s: string) => { await page.keyboard.insertText(s); await page.waitForTimeout(50) }
const slash = async (q: string) => { await page.keyboard.type('/'); await type(q); await page.waitForTimeout(150); await key('Enter', 250) }
const nav = async (n: string) => { await page.locator('.nav', { hasText: n }).click(); await page.waitForTimeout(400) }
const scene = async (n: string) => { await page.locator('.outline .scene', { hasText: n }).dblclick(); await page.waitForTimeout(500) }
const say = (t: string) => page.locator('.line', { hasText: t }).locator('.say')
const node = (t: string) => page.locator('.react-flow__node', { has: page.locator('strong', { hasText: new RegExp(`^${t}$`) }) })
const mid = async (l: any) => { const b = (await l.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
const drag = async (a: readonly [number, number], b: readonly [number, number]) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 }); await page.mouse.move(...b, { steps: 5 }); await page.waitForTimeout(80); await page.mouse.up(); await page.waitForTimeout(300) }
const saved = () => page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 })
try {
  await page.getByPlaceholder('比如：放学后的天台').fill('天台之约')
  await key('Enter')
  await page.waitForSelector('.script', { timeout: 60000 })
  // 导入写好的稿子
  await page.getByRole('button', { name: '导入稿子' }).click()
  await page.locator('.import textarea').fill(`# 放学后
放学的铃声响过很久了。
小雪：你还没回去吗？
阿树：风有点大，再待一会儿。
小雪：那我陪你。

# 一起吹风
小雪：你看，太阳要下山了。
阿树：明天也来吧。

# 先回去
阿树：我还是先走了。
小雪：……嗯，路上小心。

# 第二天
第二天早上，天很蓝。
小雪：早上好！

# 约定
小雪：以后每天都来天台吧。

# 擦肩
小雪从我身边走了过去。`)
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.waitForTimeout(500); await saved()
ok('六场都导入，占位开场被换掉', (await page.locator('.outline .scene').allInnerTexts()).join() === '放学后,一起吹风,先回去,第二天,约定,擦肩', (await page.locator('.outline .scene').allInnerTexts()).join())
  // 数值
  await nav('数值')
  await page.getByRole('button', { name: '加一个数字' }).click()
  await type('小雪好感'); await key('Enter', 300)
  // 演出
  await scene('放学后')
  await say('放学的铃声').click(); await key('Home'); await key('Enter'); await key('ArrowUp')
  await slash('背景'); await type('天台'); await key('Enter', 400); await key('Escape')
  await say('那我陪你').click(); await key('End'); await key('Enter')
  await slash('选项'); await type('留下来')
  const picks = page.locator('.choice-item select')
  await picks.nth(0).selectOption({ label: '一起吹风' })
  await page.locator('.choice-text').nth(1).fill('先走一步')
  await picks.nth(1).selectOption({ label: '先回去' })
  await page.locator('.choice-item').first().getByTitle('选了以后改数值、出现条件').click()
  await page.waitForTimeout(200)
  await shot('90-choice')
  const set = page.locator('.choice-more .form-row').first()
  await set.locator('select').first().selectOption({ label: '小雪好感' })
  await page.waitForTimeout(200)
  await set.locator('input').first().fill('3')
  await page.waitForTimeout(900); await saved()
  ok('选项写成引擎的格式', /\[seladd text="?留下来"? target=\*s_\w+ exp="f\.小雪好感 \+= 3"\]\n\[seladd text="?先走一步"? target=\*s_\w+\]\n\[select\]/.test(ks()), ks())
  // 故事图上接线
  await nav('故事图')
  await page.getByRole('button', { name: '自动整理' }).click()
  await page.waitForTimeout(800)
  await shot('91-graph')
  await drag(await mid(node('先回去').locator('.react-flow__handle-right')), await mid(node('第二天').locator('.react-flow__handle-left')))
  await drag(await mid(node('一起吹风').locator('.react-flow__handle-right')), await mid(node('第二天').locator('.react-flow__handle-left')))
  await saved()
  // 第二天：好感够就去约定，否则擦肩
  await scene('第二天')
  await say('早上好').click(); await key('End'); await key('Enter')
  await page.locator('.foot-next button', { hasText: '按数值分路' }).click()
  await page.waitForTimeout(200)
  await shot('92-jump')
  const form = page.locator('.pop')
  ok('新跳转没有假编号', !(await form.innerText()).includes('找不到'))
  await form.locator('select').first().selectOption({ label: '约定' })
  await form.locator('input.num').fill('3')
  await page.waitForTimeout(200)
  await shot('93-jump2')
  await form.getByTitle('收起').click()
  await page.locator('.foot-next select').selectOption({ label: '擦肩' })
  await page.waitForTimeout(200)
  await shot('93-jump3')
  // 第一个结局收尾
  await scene('约定')
  await say('以后每天').click(); await key('End'); await key('Enter')
  await slash('结束作品')
  await page.waitForTimeout(200)
  await page.locator('.foot-next input').fill('每天的天台')
  await page.waitForTimeout(900); await saved()
  const text = ks()
  console.log(text.slice(text.indexOf('|第二天')))
  ok('条件跳转写对', /\[jump cond="?f\.小雪好感 >= 3"? target=\*s_\w+\]\n\[jump target=\*s_\w+\]/.test(text))
  await nav('故事图')
  await page.getByRole('button', { name: '自动整理' }).click()
  await page.waitForTimeout(900)
  await shot('94-graph')
  await page.getByRole('button', { name: '体检' }).click()
  await page.waitForTimeout(400)
  await shot('95-check')
  ok('体检没有会出错的', !(await page.locator('.dialog').innerText()).includes('会出错'), await page.locator('.dialog').innerText())
  await key('Escape', 300)
  await scene('第二天')
  await say('早上好').click()
  await key('F5')
  await page.waitForSelector('.line.playing', { timeout: 40000 })
  await page.waitForTimeout(800)
  ok('能从第二天播放', (await page.locator('.line.playing').innerText()).includes('早上好'), await page.locator('.line.playing').innerText())
  await key('Shift+F5', 800)
  await page.getByRole('button', { name: '导出' }).click()
  await page.waitForTimeout(300)
  await page.locator('.dialog footer .btn.main').click()
  await page.waitForFunction(() => /导出好了|notice bad/.test(document.querySelector('.dialog')?.innerHTML ?? ''), undefined, { timeout: 150000 })
  ok('导出成功', (await page.locator('.dialog').innerText()).includes('能正常启动'), await page.locator('.dialog').innerText())
  console.log(readdirSync(join(root, '导出')).join('、'))
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
