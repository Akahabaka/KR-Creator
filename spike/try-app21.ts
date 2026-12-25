// 公开前的审查里查出的界面问题：选着卡片打字、源码第一行没写完、重复编号、存不上时重试、冲突框、删表情要问、拖文件到稿纸。用法：node spike/try-app21.ts [exe]
import { readFileSync, renameSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './app.ts'
const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '作品 plain', exe: process.argv[2] })
const root = join(works, '样例')
const file = join(root, 'data/scenario/ch1.ks')
const ks = () => readFileSync(file, 'utf8').replace('\ufeff', '').replaceAll('\r', '')
page.setDefaultTimeout(8000)
let bad = 0
const ok = (what: string, v: boolean, more: unknown = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const key = async (k: string, wait = 250) => { await page.keyboard.press(k); await page.waitForTimeout(wait) }
const saving = () => page.locator('.saving').innerText()
const saved = async () => { await page.waitForTimeout(850); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 30000 }) }
const count = (s: string) => page.locator(s).count()
const source = async (from: string, to: string) => {
  // 在源码里把一段字换成另一段
  await page.evaluate(([a, b]) => {
    const v = (document.querySelector('.cm-content') as unknown as { cmTile: { view: { state: { doc: { toString(): string } }; dispatch(x: unknown): void; focus(): void } } }).cmTile.view
    const i = v.state.doc.toString().indexOf(a)
    if (i < 0) throw new Error(`源码里没有 ${a}`)
    v.focus()
    v.dispatch({ changes: { from: i, to: i + a.length, insert: b }, selection: { anchor: i + b.length } })
  }, [from, to])
  await page.waitForTimeout(400)
}
const title = () => page.locator('.scene-head input').first().inputValue()
try {
  // 打开前先弄出一份重复编号
  writeFileSync(file, '\ufeff' + ks().replace(/\*s_bbbb\|回家路上/, '*s_aaaa|回家路上').replaceAll('\n', '\r\n'))
  await page.waitForSelector('.recent')
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.react-flow__node', { timeout: 60000 })
  await page.waitForTimeout(400)
  ok('重复编号说了一声', (await page.locator('.toasts').allInnerTexts()).join().includes('编号重复'), await page.locator('.toasts').allInnerTexts())
  await saved()
  const ids = [...ks().matchAll(/^(\*\S+)\|/gm)].map((m) => m[1])
  ok('后一场换了新编号，两场都在', new Set(ids).size === ids.length && ids.length >= 3 && ids[0] === '*s_aaaa', ids)
  writeFileSync(file, '\ufeff' + ks().replaceAll(ids[1], '*s_bbbb').replaceAll('\n', '\r\n'))
  await page.evaluate(() => dispatchEvent(new Event('focus')))
  await page.waitForTimeout(500)
  await saved()

  // ---- 稿纸：选着卡片打字
  await page.keyboard.press('Control+2')
  await page.waitForSelector('.script .card')
  await page.locator('.script .card').first().click()
  await key('Escape')
  const card = ks().split('\n').find((l) => l.startsWith('[教室'))!
  await page.evaluate(() => (document.querySelector('.ProseMirror') as HTMLElement).focus())
  ok('卡片是选中的', (await count('.ProseMirror-selectednode')) === 1)
  await page.keyboard.type('a')
  await page.keyboard.insertText('直接打字')
  await saved()
  ok('卡片还在，字在它后面', ks().includes(`${card}\na直接打字\n`), ks().slice(0, 200))

  // ---- 拖文件到稿纸
  await page.evaluate(() => {
    const d = new DataTransfer()
    d.items.add(new File(['x'], '图.png', { type: 'image/png' }))
    const at = document.querySelector('.script .line')!
    const r = at.getBoundingClientRect()
    at.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d, clientX: r.x + 200, clientY: r.y + 5 }))
  })
  await page.waitForTimeout(200)
  ok('拖文件到稿纸会指路', (await page.locator('.toasts').allInnerTexts()).join().includes('素材'), await page.locator('.toasts').allInnerTexts())

  // ---- 源码：第一行
  await page.locator('.outline .scene', { hasText: '回家路上' }).click()
  await page.waitForTimeout(300)
  await key('Control+u', 700)
  const before = ks()
  await source('*s_bbbb|回家路上', '回家路上')
  ok('第一行没写完整就提醒', (await page.locator('.advanced .notice').count()) === 1)
  await page.waitForTimeout(1200)
  ok('没写完整先不存', ks() === before)
  await shot('210-torn')
  await source('回家路上', '*s_new1|回家路上')
  await saved()
  ok('改了编号还停在这一场', (await title()) === '回家路上' && ks().includes('*s_new1|回家路上') && !(await count('.advanced .notice')), await title())
  await source('*s_new1|回家路上', '*s_new1|')
  await saved()
  ok('标题清空仍是一场', ks().includes('*s_new1|\n') && (await page.locator('.outline .scene').allInnerTexts()).join().includes('未命名'), await page.locator('.outline .scene').allInnerTexts())
  await source('*s_new1|', '*s_bbbb|回家路上')
  await saved()
  await key('Control+u')

  // ---- 冲突：外面和这里都改了
  await page.locator('.script .line .say').first().click()
  await page.keyboard.press('End')
  writeFileSync(file, '\ufeff' + ks().replace('*s_aaaa|放学后', '*s_aaaa|外面改的').replaceAll('\n', '\r\n'))
  await page.keyboard.insertText('这里改的')
  await page.waitForSelector('dialog[open]')
  await page.waitForTimeout(200)
  ok('冲突框没有预先选中按钮', await page.evaluate(() => document.activeElement?.tagName === 'DIALOG'), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)))
  await key('Enter')
  await key('Escape')
  ok('回车和 Esc 不会替人选', (await count('dialog[open]')) === 1)
  await shot('211-conflict')
  await page.locator('dialog[open] button', { hasText: '用这里的' }).click()
  await saved()
  ok('用这里的', ks().includes('这里改的') && !ks().includes('外面改的'))

  // ---- 存不上：剧本文件的位置被占住
  const away = `${file}.away`
  renameSync(file, away)
  mkdirSync(file)
  await page.locator('.script .line .say').first().click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('再来')
  await page.waitForFunction(() => document.querySelector('.saving')?.classList.contains('error') || !!document.querySelector('dialog[open]'), undefined, { timeout: 8000 })
  if (await count('dialog[open]')) await page.locator('dialog[open] button', { hasText: '用这里的' }).click()
  await page.waitForFunction(() => document.querySelector('.saving')?.classList.contains('error'), undefined, { timeout: 8000 })
  ok('没存上会说原因，能点', (await page.locator('button.saving').getAttribute('title'))!.startsWith('原因：') && (await saving()).includes('重试'), await saving())
  await shot('212-error')
  rmSync(file, { recursive: true })
  renameSync(away, file)
  // 不去点它，等软件自己再试
  await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存' || !!document.querySelector('dialog[open]'), undefined, { timeout: 15000 })
  if (await count('dialog[open]')) await page.locator('dialog[open] button', { hasText: '用这里的' }).click()
  await saved()
  ok('自己又存上了', ks().includes('再来'))

  // ---- 删表情先问
  await page.keyboard.press('Control+3')
  await page.waitForSelector('.face-grid')
  const faces = await count('.face-grid .face:not(.add)')
  await page.locator('.face-grid .face', { hasText: '微笑' }).click()
  await page.locator('.face-tools button', { hasText: '删除' }).click()
  await page.waitForTimeout(250)
  ok('用到的表情删之前先问', (await page.locator('dialog[open]').innerText()).includes('处用到“微笑”'), await count('dialog[open]'))
  await page.locator('dialog[open] button', { hasText: '取消' }).click()
  await page.waitForTimeout(200)
  ok('取消就不删', (await count('.face-grid .face:not(.add)')) === faces)

  // ---- 界面出错时的说明页，重新载入后回到作品
  await page.keyboard.press('Control+1')
  await page.waitForSelector('.react-flow__controls')
  ok('缩放按钮是中文提示', (await page.locator('.react-flow__controls button').evaluateAll((l) => l.map((x) => x.getAttribute('title') ?? x.getAttribute('aria-label')))).join() === '放大,缩小,看到全部')
  // 让剧本页真的出一次错：只在它重画时抛异常
  await page.evaluate(() => {
    const own = Array.prototype.some
    Array.prototype.some = function (this: unknown[], ...a: Parameters<typeof own>) {
      if (new Error().stack?.includes('SceneEditor')) throw new Error('试着出错')
      return own.apply(this, a)
    } as typeof own
  })
  await page.keyboard.press('Control+2')
  await page.waitForSelector('.crashed')
  await shot('213-crashed')
  ok('出错时有说明', (await page.locator('.crashed').innerText()).includes('试着出错'))
  await page.locator('.crashed button').click()
  await page.waitForSelector('.topbar', { timeout: 20000 })
  ok('重新载入后回到作品', (await page.locator('.work-title input').inputValue().catch(() => page.locator('.topbar input').first().inputValue())) !== '')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('21-fail')
} finally {
  await app.close()
  console.log(logs.filter((l) => !l.includes('Content-Security') && !l.includes('试着出错') && !l.includes('404')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
}
