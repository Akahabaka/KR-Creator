// Word 和 GBK 稿子、“如果”表单、整章源码、关窗口时保存、存不上时先问。
import { chmodSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const exe = process.argv[2]
const file = 'data/scenario/ch1.ks'
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const one = await launch({ fresh: true, copy: '作品 plain', exe })
const root = join(one.works, '样例')
const ks = () => readFileSync(join(root, file), 'utf8').replaceAll('\r', '')
const close = async (app: typeof one.app) => { const gone = new Promise((r) => app.process().once('exit', r)); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); return Promise.race([gone.then(() => true), new Promise((r) => setTimeout(() => r(false), 6000))]) }
try {
  const { page, shot } = one
  const saved = () => page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 30000 })
  const drop = async (sel: string, f: string) => {
    const b = (await page.locator(sel).first().boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    for (const t of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type: t, x: b.x + b.width / 2, y: b.y + b.height / 2, data: { items: [], files: [join(work, '素材', f)], dragOperationsMask: 1 } })
    await page.waitForTimeout(600)
  }
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.getByRole('button', { name: '导入稿子' }).click()
  await drop('.import', '老稿子.txt')
  ok('GBK 的 TXT 不乱码', (await page.locator('.import textarea').inputValue()).includes('这是记事本存的'))
  await drop('.import', '我的稿子.docx')
  const side = (await page.locator('.import-side').innerText()).replaceAll('\n', ' ')
  ok('Word 标题分成两场', /雨天.*3 句.*雨停之后.*2 句/.test(side), side)
  ok('Word 里的 & 没变', (await page.locator('.import textarea').inputValue()).includes('走吧 & 回家'))
  await shot('100-docx')
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.waitForTimeout(400)
  await saved()
  ok('接在原来的场景后面', ks().includes('|雨停之后\n【小雪】走吧 & 回家。'), ks())
  // 如果
  await page.locator('.line', { hasText: '没带伞吗' }).locator('.say').click()
  await page.keyboard.press('End')
  await page.locator('.insert-bar button, .toolbar button, button').filter({ hasText: /^如果$/ }).first().click()
  await page.waitForTimeout(400)
  await shot('101-if')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900); await saved()
  ok('“如果”三段齐全', /\[if exp=.*\]\n[\s\S]*\[else\]\n[\s\S]*\[endif\]/.test(ks()))
  // 整章源码
  await page.getByRole('button', { name: '高级' }).click()
  await page.getByRole('radio', { name: '整章源码' }).click().catch(() => page.getByText('整章源码').click())
  await page.waitForTimeout(500)
  await shot('102-chapter')
  ok('整章源码里有别的场景', (await page.locator('.cm-content').innerText()).includes('|回家路上'))
  await page.getByRole('radio', { name: '本场景' }).click().catch(() => page.getByText('本场景').click())
  await page.waitForTimeout(300)
  // 打完字马上关窗口
  await page.locator('.line', { hasText: '忘了' }).locator('.say').click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('真的忘了。')
  ok('关窗口', (await close(one.app)) as boolean)
  ok('关窗口前存好了', ks().includes('……忘了。真的忘了。'))
} catch (e) { bad++; console.log('失败', e); await one.shot('fail').catch(() => {}); await one.app.close().catch(() => {}) }

const two = await launch({ exe })
try {
  const { page, shot } = two
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.studio', { timeout: 60000 })
  await page.locator('.outline .scene', { hasText: '雨天' }).dblclick()
  await page.waitForTimeout(400)
  chmodSync(join(root, file), 0o444)
  await page.locator('.line', { hasText: '真的忘了' }).locator('.say').click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('这句存不上。')
  ok('存不上时不直接关', !(await close(two.app)))
  await shot('103-cannot-save')
  const text = await page.locator('.dialog').innerText()
  ok('说清原因', text.includes('只读') && text.includes('ch1.ks'), text)
  chmodSync(join(root, file), 0o666)
  await page.locator('.dialog').getByRole('button', { name: '取消' }).click()
  await page.waitForTimeout(300)
  ok('修好以后能正常关', (await close(two.app)) as boolean)
  ok('那句话没丢', ks().includes('真的忘了。这句存不上。'))
} catch (e) { bad++; console.log('失败', e); await two.shot('fail').catch(() => {}); await two.app.close().catch(() => {}) }
finally { chmodSync(join(root, file), 0o666) }
console.log([...one.logs, ...two.logs].filter((l) => !l.includes('404')).join('\n'))
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
