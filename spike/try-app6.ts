// 故事图的操作、导入稿子、真实素材。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const root = join(works, '样例')
const ks = (n = 1) => readFileSync(join(root, `data/scenario/ch${n}.ks`), 'utf8').replaceAll('\r', '')
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const type = async (s: string) => { await page.keyboard.insertText(s); await page.waitForTimeout(40) }
const key = async (k: string, wait = 80) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const node = (t: string) => page.locator('.react-flow__node', { has: page.locator('strong', { hasText: new RegExp(`^${t}$`) }) })
const mid = async (l: ReturnType<typeof node>) => { const b = (await l.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
const drag = async (a: readonly [number, number], b: readonly [number, number]) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 5 }); await page.mouse.move(...b, { steps: 5 }); await page.waitForTimeout(50); await page.mouse.up(); await page.waitForTimeout(250) }
const M = (f: string) => join(work, '素材', f)
/** 模拟把文件拖到某个区域。 */
const drop = async (sel: string, files: string[]) => {
  // 真实拖放带磁盘路径，这里借 CDP 的输入接口
  const l = page.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const data = { items: [], files, dragOperationsMask: 1 }
  for (const t of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type: t, x: b.x + b.width / 2, y: b.y + b.height / 2, data })
  await page.waitForTimeout(1500)
}
const idle = async () => { await page.waitForTimeout(400); const t = Date.now(); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }); await page.waitForTimeout(300); console.log('  等了', Date.now() - t, 'ms') }
try {
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.react-flow__node', { timeout: 60000 })
  await page.waitForTimeout(700)
  // 好结局 → 拖到空白，新建场景
  const h = await mid(node('好结局').locator('.react-flow__handle-right') as any)
  await drag(h, [h[0] - 40, h[1] + 170])
  await shot('60-newscene')
  await type('尾声'); await key('Enter', 900)
  ok('拖到空白新建场景', await node('尾声').count() === 1)
  ok('上一场改成跳到新场景', /\*s_eeee\|好结局[\s\S]*?\[jump target=\*s_\w+\]/.test(ks(2)) || /好结局[\s\S]*?\[jump target=\*s_\w+\]/.test(ks(2)), ks(2))
  await page.waitForTimeout(500)
  await shot('61-graph')
  // 选项改接：放学后「再待会儿」→ 回家路上
  await drag(await mid(node('放学后').locator('.react-flow__handle-right').nth(1) as any), await mid(node('回家路上').locator('.react-flow__handle-left') as any))
  await page.waitForTimeout(900)
  ok('选项改接', ks().includes('text="再待会儿" target=*s_bbbb'), ks().slice(0, 500))
  ok('体检发现走不到天台', (await page.locator('.topbar').innerText()).includes('体检'))
  await key('Control+z', 900)
  ok('撤销改接', ks().includes('text="再待会儿" target=*s_cccc'))
  // 移动节点并记住
  const a = await mid(node('天台'))
  await drag([a[0] - 60, a[1] - 20], [a[0] - 60, a[1] + 130])
  await page.waitForTimeout(900)
  ok('位置存下来', existsSync(join(root, '.krc/layout.json')) && readFileSync(join(root, '.krc/layout.json'), 'utf8').includes('s_cccc'))
  // 右键删除
  await node('尾声').click({ button: 'right' })
  await page.waitForTimeout(100)
  await shot('62-menu')
  await page.locator('.menu button', { hasText: '删除' }).click()
  await page.waitForTimeout(150)
  ok('删除前先问，默认停在取消', await page.evaluate(() => document.activeElement?.textContent) === '取消')
  await page.locator('.dialog .btn.bad').click()
  await page.waitForTimeout(900)
  ok('删除场景', await node('尾声').count() === 0 && !ks(2).includes('尾声'))
  // 导入稿子
  await page.getByRole('button', { name: '导入稿子' }).click()
  await page.waitForTimeout(150)
  await page.locator('.import textarea').fill('第一场 雨天\n小雪：没带伞？\n阿凛：忘了。\n老师：早点回去。\n小雪：一起走吧。\n老师：路上小心。\n雨越下越大。\n\n第二场 车站\n阿凛：谢谢你送我。\n时间：晚上七点')
  await page.waitForTimeout(200)
  await shot('63-import')
  await page.getByRole('button', { name: '导入', exact: true }).click()
  await page.waitForTimeout(1500)
  await shot('64-imported')
  ok('导入两场', /\|(第一场 )?雨天/.test(ks(2)) && /\|(第二场 )?车站/.test(ks(2)), ks(2))
  ok('新角色登记', readFileSync(join(root, 'project.krc.json'), 'utf8').includes('"老师"'))
  ok('时间没被当成人', !ks().includes('【时间】'))
  // 素材
  await page.locator('.nav', { hasText: '角色' }).click()
  await page.waitForTimeout(300)
  await drop('.face-grid', [M('小雪_平静.png'), M('小雪_微笑.png'), M('大笑.png')])
  await idle()
  await shot('65-role')
  const proj = () => JSON.parse(readFileSync(join(root, 'project.krc.json'), 'utf8'))
  const c = proj().characters[0]
  ok('表情按文件名对上', c.faces.filter((f: any) => f.original).map((f: any) => f.name).join() === '平静,微笑,大笑', JSON.stringify(c.faces))
  await page.locator('.nav', { hasText: '素材' }).click()
  await page.waitForTimeout(200)
  await drop('.wall', [M('海边 (1).jpg')])
  await idle()
  await shot('66-bg')
  ok('背景名字取自文件名', proj().backgrounds.some((b: any) => b.name === '海边_1' && b.originals.day), JSON.stringify(proj().backgrounds))
  await page.getByRole('radio', { name: 'CG' }).click()
  await drop('.wall', [M('重逢.webp')])
  await idle()
  ok('CG 支持 webp', existsSync(join(root, 'data/evimage/重逢.png')) && readFileSync(join(root, 'data/evimage/重逢.png')).length > 45000, readdirSync(join(root, 'data/evimage')).join())
  await drop('.wall', [M('坏图.png')])
  ok('坏图片有提示', (await page.locator('.toasts').innerText()).length > 0)
  ok('坏图不留空条目', !proj().pictures.some((x: any) => x.name === '坏图'))
  await shot('67-cg')
  await page.getByRole('radio', { name: '音乐' }).click()
  await drop('.sounds', [M('波浪声.wav')])
  ok('音乐收下', (await page.locator('.sound').allInnerTexts()).join().includes('波浪声'))
  await shot('68-bgm')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
