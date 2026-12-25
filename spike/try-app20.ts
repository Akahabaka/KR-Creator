// 抽查发现的几处：没填完就切页、替作者打的斜杠、替换到底和撤销、只能查看的章节、打开错的文件夹、放大后把窗口变窄。用法：node spike/try-app20.ts [exe]
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const root = join(works, '样例')
const ks = (n = 1) => readFileSync(join(root, `data/scenario/ch${n}.ks`), 'utf8').replace('\ufeff', '').replaceAll('\r', '')
page.setDefaultTimeout(8000)
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const key = async (k: string, wait = 200) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const type = async (s: string, wait = 150) => { await page.keyboard.insertText(s); await page.waitForTimeout(wait) }
const saved = async () => { await page.waitForTimeout(850); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 15000 }) }
const count = (s: string) => page.locator(s).count()
const right = async (s: string | ReturnType<typeof page.locator>, position?: { x: number; y: number }) => { await (typeof s === 'string' ? page.locator(s).first() : s).click({ button: 'right', ...(position ? { position } : {}) }); await page.waitForTimeout(200) }
const menu = async () => (await count('.menu')) ? (await page.locator('.menu button span').allInnerTexts()) : []
const pick = async (t: string, wait = 350) => { await page.locator('.menu button', { hasText: t }).first().click(); await page.waitForTimeout(wait) }
const zoomNow = () => app.evaluate(({ BrowserWindow }) => Math.round(BrowserWindow.getAllWindows()[0].webContents.getZoomFactor() * 100))
const row = (t: string) => page.locator('.script .line', { hasText: t }).first()
const title = () => page.locator('.scene-title').inputValue()
const toasts = async () => (await page.locator('.toasts').innerText().catch(() => ''))
/** 在别的程序里改了剧本，再回到窗口。 */
const outsideEdit = async (n: number, f: (s: Buffer) => Buffer) => {
  const p = join(root, `data/scenario/ch${n}.ks`)
  writeFileSync(p, f(readFileSync(p)))
  await page.evaluate(() => dispatchEvent(new Event('focus'))); await page.waitForTimeout(500)
}
const swap = (a: string, b: string) => (s: Buffer) => Buffer.from(s.toString('utf8').replace(a, b))
try {
  await page.waitForSelector('.recent')
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.react-flow__node', { timeout: 30000 }); await page.waitForTimeout(500)
  await key('Control+2', 500)

  // ---- 没填完就按快捷键
  await page.locator('.scene-title').fill('放学以后')
  await key('Control+s', 500)
  ok('标题没按回车，Ctrl+S 也存得下，光标还在标题里', ks().includes('|放学以后') && (await page.evaluate(() => document.activeElement?.classList.contains('scene-title'))), ks().slice(0, 40))
  await page.locator('.scene-title').fill('放学后')
  await key('Control+1', 400); await key('Control+2', 400)
  ok('标题没按回车就切页，字还在', (await title()) === '放学后', await title())

  // ---- 替作者打的斜杠
  await right(row('风吹起').locator('.say')); await pick('插入背景')
  await key('Control+1', 400); await saved()
  ok('插到一半切走，不留下斜杠', !/^\//m.test(ks()), ks())
  await key('Control+2', 500)
  await right(row('风吹起').locator('.say')); await pick('插入背景')
  await type('背景'); await key('ArrowUp'); await key('Home'); await page.waitForTimeout(150)
  ok('光标移走，斜杠和找的字一起收走', !(await page.locator('.script').innerText()).includes('/背景'), await page.locator('.script').innerText())
  await key('Escape')
  await right(row('风吹起').locator('.say')); await pick('插入背景')
  await page.keyboard.type('这时候 走廊里'); await page.waitForTimeout(200)
  ok('接着写成一句话，只去掉斜杠', (await page.locator('.script').innerText()).includes('这时候 走廊里') && !(await page.locator('.script').innerText()).includes('/这时候'), await page.locator('.script').innerText())
  await saved()
  ok('剧本里也是这样', ks().includes('\n这时候 走廊里\n'), ks())
  await key('Control+Shift+k', 300); await saved()

  // ---- 打出来的【名字】
  await row('风吹起').locator('.say').click(); await key('End'); await key('Enter')
  await page.keyboard.type('【小雪】来了'); await saved()
  ok('打出【小雪】就是小雪在说', ks().includes('【小雪】来了\n') && (await row('来了').locator('.who').innerText()).includes('小雪'), ks())
  await key('Control+Shift+k', 300); await saved()

  // ---- 查找替换
  await outsideEdit(1, swap('风吹起了窗帘。', '老师：风吹起了窗帘。'))
  await key('Control+f'); await type('老师'); await page.waitForTimeout(300)
  ok('查找时不问是不是人名', !(await count('.stranger')))
  await key('Escape', 300)
  ok('Esc 关的是查找栏，没有把老师记成不是人名', !(await count('.find-bar')) && !readFileSync(join(root, 'project.krc.json'), 'utf8').includes('notNames'))
  ok('回到稿纸就会问', (await count('.stranger')) === 1)
  await key('Escape')
  await key('Control+h', 300)
  await page.locator('.find-bar input').first().fill('走'); await page.waitForTimeout(200)
  await page.locator('.find-bar input').nth(1).fill('走走')
  const all = Number((await page.locator('.find-bar em').innerText()).split('/')[1] ?? 0)
  for (let i = 0; i < 8 && !(await toasts()).includes('后面没有了'); i++) await key('Enter', 500)
  await saved()
  const n1 = (ks() + ks(2)).split('走走').length - 1
  ok('逐个替换到底会停下来说一声，不会把换过的再换', (await toasts()).includes('后面没有了') && n1 > 0 && n1 <= all && !(ks() + ks(2)).includes('走走走'), [all, n1, await toasts()])
  await page.locator('.find-bar input').nth(1).focus()
  await key('Control+z', 400); await saved()
  ok('在查找栏里撤销的是替换', (ks() + ks(2)).split('走走').length - 1 === n1 - 1 && (await page.locator('.find-bar input').nth(1).inputValue()) === '走走', [n1, await page.locator('.find-bar input').nth(1).inputValue()])
  await page.locator('.find-bar button', { hasText: '全部替换' }).click(); await page.waitForTimeout(300)
  ok('全部替换后能撤销', (await page.locator('.toasts button', { hasText: '撤销' }).count()) === 1)
  await key('Escape')
  await page.keyboard.type('啊'); await page.waitForTimeout(200)
  ok('又打了字，提示里的撤销就收起来', !(await page.locator('.toasts button', { hasText: '撤销' }).count()))
  await key('Control+z', 300); await key('Control+z', 300); await saved()

  // ---- 存到一半失败
  const was = [ks(), ks(2)]
  await key('Control+h', 300)
  await page.locator('.find-bar input').first().fill('一'); await page.waitForTimeout(200)
  await page.locator('.find-bar input').nth(1).fill('壹')
  chmodSync(join(root, 'data/scenario/ch2.ks'), 0o444)
  await page.locator('.find-bar button', { hasText: '全部替换' }).click(); await page.waitForTimeout(1500)
  const half = [ks().includes('壹'), ks(2).includes('壹'), await page.locator('.saving').innerText()]
  chmodSync(join(root, 'data/scenario/ch2.ks'), 0o666)
  await page.locator('.find-bar input').nth(1).focus(); await key('Control+z', 300); await saved()
  ok('第二章存不上时撤销，已经写好的第一章也变回来', half[0] === true && half[1] === false && half[2] !== '已保存' && ks() === was[0] && ks(2) === was[1], [half, ks(), ks(2)])
  await key('Escape')

  // ---- 小面板上的菜单
  await page.locator('.outline .scene', { hasText: '放学后' }).click(); await page.waitForTimeout(400)
  await row('生僻字').locator('.who').click(); await page.waitForTimeout(250)
  await right('.speaker-menu input')
  ok('小面板的输入框也有右键菜单', (await menu()).includes('粘贴'), await menu())
  await key('Escape')
  ok('Esc 只关最上面的菜单', !(await count('.menu')) && (await count('.speaker-menu')) === 1)
  await key('Escape')
  ok('再按一次关小面板', !(await count('.speaker-menu')))

  // ---- 菜单开着时剧本变了
  await saved()
  await right(row('生僻字').locator('.say'))
  await outsideEdit(1, swap('你还没回去吗？', '你还没回去吗？\r\n天快黑了。'))
  const before = ks()
  if (await count('.menu')) await pick('删除这一行')
  await saved()
  ok('菜单开着时剧本变了，不会删错行', ks() === before && before.includes('天快黑了'), ks())

  // ---- 只能查看的章节
  const good = readFileSync(join(root, 'data/scenario/ch2.ks'))
  await outsideEdit(2, (s) => Buffer.concat([s, Buffer.from([0xff, 0xfe, 0x80, 0x81, 0x0d, 0x0a])]))
  await page.locator('.outline .scene', { hasText: '第二天早上' }).click(); await page.waitForTimeout(500)
  ok('外面存成认不出的编码：说明只能查看', (await page.locator('.notice').innerText().catch(() => '')).includes('只能查看'))
  await right(page.locator('.outline .scene', { hasText: '第二天早上' }))
  const off = await page.locator('.menu button:disabled span').allInnerTexts()
  ok('只能查看的一场，改动的事都点不了', ['再来一份', '改标题', '删除'].every((x) => off.includes(x)), off)
  await key('Escape')
  const paper = await page.locator('.script').innerText()
  await key('Control+u', 600)
  await page.locator('.handbook-list article button').first().click(); await page.waitForTimeout(400)
  ok('从手册插入会说明改不了，稿纸不变', (await toasts()).includes('只能查看') && (await page.locator('.script').innerText()) === paper, await toasts())
  await key('Control+u', 400)
  await key('Control+n', 400)
  ok('Ctrl+N 也不会在里面加场景', !(await count('.dialog')))
  await outsideEdit(2, () => good)
  ok('另存成 UTF-8 后回来就能改', !(await count('.notice')))
  await page.locator('.scene-title').fill('第二天清早'); await key('Enter', 300); await saved()
  ok('改了也存得下', ks(2).includes('|第二天清早'), ks(2).slice(0, 60))

  // ---- 打开错的文件夹
  await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }) }, works)
  await key('Control+o', 900)
  ok('选错文件夹还留在手上的作品里', (await toasts()).includes('不是 KR Creator 的作品') && (await count('.studio')) === 1 && !(await page.locator('.topbar button').nth(1).isDisabled()), await toasts())

  // ---- 放大后把窗口变窄
  const size = (w: number, h: number) => app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s[0], s[1]), [w, h] as const)
  await size(1440, 900); await key('Control+0')
  for (let i = 0; i < 9; i++) await key('Control+=', 120)
  ok('宽窗口能放到 200%', (await zoomNow()) === 200, await zoomNow())
  await size(1040, 640); await page.waitForTimeout(400)
  ok('窗口变窄，倍数跟着降到排得下', (await zoomNow()) === 125, await zoomNow())
  await size(1440, 900); await page.waitForTimeout(400)
  ok('拉宽就回到原来选的倍数', (await zoomNow()) === 200, await zoomNow())
  await key('Control+0')
} catch (e) {
  bad++
  console.log('出错', e, logs.slice(-6))
  await shot('20x-error').catch(() => {})
}
console.log(logs.filter((l) => !/404/.test(l)).slice(0, 12).join('\n'))
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
await app.close()
process.exit(bad ? 1 : 0)
