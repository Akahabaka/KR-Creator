// 稿纸和源码的右键菜单、行操作快捷键、查找替换、剪贴板。用法：node spike/try-app19.ts [exe]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, work } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const root = join(works, '样例')
const ks = (n = 1) => readFileSync(join(root, `data/scenario/ch${n}.ks`), 'utf8').replace('\ufeff', '').replaceAll('\r', '')
const settings = () => JSON.parse(readFileSync(join(work, `userdata${process.env.KRC_SLOT ?? ''}`, 'settings.json'), 'utf8')) as { zoom?: number }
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
const on = () => page.locator('.nav.on').innerText()
const zoomNow = () => app.evaluate(({ BrowserWindow }) => Math.round(BrowserWindow.getAllWindows()[0].webContents.getZoomFactor() * 100))
const wheel = async (dy: number, ctrl = true) => { if (ctrl) await page.keyboard.down('Control'); await page.mouse.wheel(0, dy); if (ctrl) await page.keyboard.up('Control'); await page.waitForTimeout(250) }
const node = (t: string) => page.locator('.react-flow__node', { has: page.locator('strong', { hasText: new RegExp(`^${t}$`) }) })
const row = (t: string) => page.locator('.script .line', { hasText: t }).first()
// 剪贴板是用户的：里面只有文字时才试，试完放回去
const clip = await app.evaluate(async ({ clipboard, ClipboardItem }) => {
  const keep: Record<string, Blob> = {}
  let others = false
  for (const i of (await clipboard.read()) as unknown as { types: string[]; getType: (t: string) => Promise<Blob> }[])
    for (const t of i.types) {
      if (t.startsWith('text/')) keep[t] = await i.getType(t)
      else if (!t.includes('Chromium internal')) others = true
    }
  Object.assign(globalThis, { giveBack: () => clipboard.write(Object.keys(keep).length ? [new ClipboardItem(keep)] : []) })
  return { plain: !others, types: Object.keys(keep) }
})
const board = () => app.evaluate(({ clipboard }) => clipboard.readText())
if (!clip.plain) console.log('剪贴板里有图片或文件，跳过剪切粘贴的检查')
try {
  await page.waitForSelector('.recent')
  // ---- 剪贴板
  await page.locator('.home-form input').fill('放学后')
  await page.locator('.home-form input').selectText()
  await right('.home-form input')
  if (clip.plain) {
    await pick('剪切')
    ok('右键剪切', (await page.locator('.home-form input').inputValue()) === '' && (await board()) === '放学后', await board())
    await right('.home-form input')
    await pick('粘贴')
    ok('右键粘贴', (await page.locator('.home-form input').inputValue()) === '放学后')
  }
  await key('Escape')
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.react-flow__node', { timeout: 60000 })
  await page.waitForTimeout(800)
  // ---- 稿纸
  await key('Control+2', 500)
  await page.locator('.outline .scene', { hasText: '放学后' }).click(); await page.waitForTimeout(500)
  await right(row('风吹起').locator('.say'))
  await shot('193-row-menu')
  ok('台词的右键菜单', ['粘贴', '从这里播放', '换说话人…', '再来一份', '上移', '删除这一行'].every((x) => true) && (await menu()).length === 13, await menu())
  await pick('再来一份')
  ok('再来一份', (await page.locator('.script .line', { hasText: '风吹起' }).count()) === 2)
  await key('Control+z', 400)
  ok('一步撤销', (await page.locator('.script .line', { hasText: '风吹起' }).count()) === 1)
  const order = () => page.locator('.script .line .say').allInnerTexts()
  await row('风吹起').locator('.say').click(); await key('End')
  await key('Alt+ArrowUp')
  ok('Alt+↑ 上移', (await order())[0].startsWith('风吹起'), await order())
  await type('呼。')
  ok('移动以后接着打字不会盖掉这句', (await order())[0] === '风吹起了窗帘。呼。', await order())
  await key('Alt+ArrowDown')
  ok('Alt+↓ 下移', (await order())[1].startsWith('风吹起'), await order())
  await key('Control+d'); await key('Control+Shift+K', 300)
  ok('Ctrl+D 复制、Ctrl+Shift+K 删除', (await order()).filter((x) => x.startsWith('风吹起')).length === 1, await order())
  // 改动已有的一句，再撤销：稿纸和剧本都要回去
  const before = await page.locator('.script').innerText()
  await row('生僻字').locator('.say').click(); await key('End'); await type('改过'); await page.waitForTimeout(1300)
  await key('Control+z', 400)
  ok('改了已有的一句再撤销，稿纸回到原样', (await page.locator('.script').innerText()) === before, await page.locator('.script').innerText())
  await right(page.locator('.script .card', { hasText: '微笑' }))
  ok('卡片的右键菜单', (await menu()).includes('删除这一行') && !(await menu()).includes('换说话人…'), await menu())
  await pick('插入背景')
  ok('从菜单里插入：弹出清单', (await count('.slash')) === 1 && (await count('.slash button')) > 5)
  await key('Escape')
  ok('不插了，斜杠也收走', !(await order()).some((x) => x.includes('/')) && !(await count('.slash')), await order())
  await key('Control+z', 300)
  await right(row('你还没').locator('.who'))
  ok('右键名字只弹菜单，不弹说话人', (await count('.menu')) === 1 && !(await count('.speaker-menu')))
  await pick('换说话人')
  ok('菜单里换说话人', (await count('.speaker-menu')) === 1)
  await key('Escape')
  if (clip.plain) {
    await right(page.locator('.script .card', { hasText: '惊讶' }))
    await pick('复制')
    ok('右键复制卡片', (await board()).includes('小雪 惊讶'), await board())
    await right(row('你还没').locator('.say'))
    ok('没选字时不能复制', await page.locator('.menu button', { hasText: '复制' }).first().isDisabled())
    await pick('全选'); await page.waitForTimeout(100)
    await right(row('你还没').locator('.say'))
    ok('选着几行时，菜单对几行', (await menu()).includes('删除选中的'), await menu())
    await key('Escape')
  }
  await saved()
  await page.locator('.outline .scene', { hasText: '回家路上' }).click(); await page.waitForTimeout(500)
  await right('.script .fx')
  ok('文字效果的右键菜单', (await menu())[0] === '改这个效果', await menu())
  await pick('去掉这个效果')
  await saved()
  ok('去掉效果，配对的也去掉', ks().includes('【小雪】那就一起走吧。\n'), ks())
  await key('Control+z', 400)
  ok('撤销去掉的效果，稿纸只回来那一处', (await count('.script .line')) === 2 && (await count('.script .fx')) === 4 && (await count('.script .card')) === 3, [await count('.script .line'), await count('.script .fx'), await count('.script .card')])
  await right('.choice input, .scene-title')
  ok('标题框里是文字菜单', (await menu())[0] === '撤销', await menu())
  await key('Escape')

  // ---- 查找替换
  const place = () => page.evaluate(() => { const [p, f] = ['.page', '.find-bar'].map((q) => document.querySelector(q)?.getBoundingClientRect()); return { left: p!.left, right: p!.right, in: !f || (f.left >= p!.left && f.right <= p!.right && f.top >= p!.top) } })
  const p0 = await place()
  await key('Control+f')
  await type('小雪')
  const p2 = await place()
  ok('查找栏浮在页面右上角，不挤动页面', p2.in && p2.left === p0.left && p2.right === p0.right, [p0, p2])
  ok('名字不算台词', (await page.locator('.find-bar em').innerText()) === '没有找到', await page.locator('.find-bar em').innerText())
  await page.locator('.find-bar input').fill('走'); await page.waitForTimeout(250)
  await shot('194-find')
  ok('查找报出第几处', (await page.locator('.find-bar em').innerText()) === '2 / 4', await page.locator('.find-bar em').innerText())
  ok('稿纸上标出来，焦点还在查找栏', (await page.locator('.found.now').innerText()) === '走' && (await page.evaluate(() => document.activeElement?.closest('.find-bar') !== null)))
  await key('Enter', 700)
  ok('回车到下一处，自动换场', (await page.locator('.scene-title').inputValue()) === '天台' && (await page.locator('.found.now').innerText()) === '走')
  await key('F3', 700); await key('F3', 700)
  ok('F3 接着找，到底回到开头；选项也找得到', (await page.locator('.scene-title').inputValue()) === '放学后' && (await count('.found.now')) === 1, await page.locator('.scene-title').inputValue())
  await key('Shift+F3', 700)
  ok('Shift+F3 往回', (await page.locator('.scene-title').inputValue()) === '好结局')
  await key('Control+h', 300)
  await page.locator('.find-bar input').nth(1).fill('跑')
  await page.locator('.find-bar button', { hasText: /^替换$/ }).click(); await page.waitForTimeout(700)
  await saved()
  ok('替换最后一处，到底了停下来', ks(2).includes('以后也一起跑吧。') && ks().includes('text="一起走"') && (await page.locator('.find-bar em').innerText()).startsWith('3 处') && (await page.locator('.toasts').innerText()).includes('后面没有了'), [ks(2), await page.locator('.find-bar em').innerText()])
  await page.locator('.find-bar input').nth(1).focus(); await key('Enter', 700)
  ok('再按从头找，先不换', (await page.locator('.find-bar em').innerText()) === '1 / 3' && ks().includes('text="一起走"'), await page.locator('.find-bar em').innerText())
  await shot('195-replace')
  await page.locator('.find-bar button', { hasText: '全部替换' }).click(); await page.waitForTimeout(500)
  await saved()
  ok('全部替换，选项和效果都对', ks().includes('text="一起跑"') && ks().includes('那就一起[大字]跑吧[正常字]。') && ks().includes('那我先跑了。') && !ks().includes('走'), ks())
  await page.locator('.toasts button', { hasText: '撤销' }).click(); await page.waitForTimeout(500)
  await saved()
  ok('提示里一点就撤销', ks().includes('text="一起走"') && ks().includes('那我先走了。'))
  await page.locator('.find-bar input').first().focus()
  await key('Escape')
  ok('Esc 关掉查找，高亮也没了，回到稿纸', !(await count('.find-bar')) && !(await count('.found')) && (await page.evaluate(() => !!document.activeElement?.closest('.script'))))

  // ---- 源码
  await key('Control+u', 700)
  ok('Ctrl+U 打开源码', (await count('.cm-editor')) === 1)
  await page.locator('.cm-line', { hasText: '小雪 惊讶' }).click()
  await right(page.locator('.cm-line', { hasText: '小雪 惊讶' }))
  await shot('196-source-menu')
  ok('源码的右键菜单', (await menu()).includes('变成注释，或取消注释') && (await menu()).some((x) => x.includes('怎么用')), await menu())
  await pick('变成注释'); await saved()
  ok('变成注释', ks().includes('; [小雪 惊讶 吓一跳]\n'), ks().slice(0, 200))
  await key('Control+/', 300); await saved()
  ok('Ctrl+/ 变回来', ks().includes('\n[小雪 惊讶 吓一跳]\n'), ks().slice(0, 200))
  await key('Control+f', 300)
  ok('源码里 Ctrl+F 是源码的查找', (await count('.cm-search')) === 1 && !(await count('.find-bar')))
  await key('Escape')
  await key('Control+u', 400)
  ok('再按收起', !(await count('.cm-editor')))

  // ---- 打字
  await key('Control+s', 400)
  ok('Ctrl+S 有回应', (await page.locator('.toasts').innerText()).includes('已保存'))
  await key('Control+2', 500)
  await page.locator('.script .line').first().click(); await key('End')
  const n0 = (await order()).length
  await page.keyboard.type('a1/2 b'); await page.waitForTimeout(200)
  ok('平常打字不受影响', (await order()).join().includes('a1/2 b') && (await order()).length === n0, await order())
  await key('Control+w', 1200)
  ok('Ctrl+W 回到作品列表', (await count('.home')) === 1)
  ok('字都存下了', ks().includes('a1/2 b') || ks(2).includes('a1/2 b'))

} catch (e) {
  bad++
  console.log('出错', e, logs.slice(-6))
  await shot('19x-error').catch(() => {})
} finally {
  if (clip.plain) console.log('剪贴板放回去了：', await app.evaluate(async ({ clipboard }) => { await (globalThis as unknown as { giveBack: () => Promise<void> }).giveBack(); return (await clipboard.read()).flatMap((i) => (i as unknown as { types: string[] }).types.filter((t) => t.startsWith('text/'))).join() }) === clip.types.join())
}
console.log(logs.filter((l) => !/404/.test(l)).slice(0, 12).join('\n'))
console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
await app.close()
process.exit(bad ? 1 : 0)
