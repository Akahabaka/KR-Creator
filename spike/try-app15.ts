// 补测：卡片里“选文件…”加声音、播放“如果”里的句子、只拖一张对不上名字的立绘、起始页的版本和许可。用法：node spike/try-app15.ts [exe]
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createProject, renderAll, saveChapter, saveProject } from '../src/main/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { launch, roleImage, work } from './app.ts'
import { CH1, CH2, storyProject } from '../tests/story.ts'

const root = resolve(import.meta.dirname, '..')
setFonts(join(root, 'resources/fonts'))
const from = join(work, '补测样例')
rmSync(from, { recursive: true, force: true })
createProject(from, '补测', join(root, 'resources/template'))
renderAll(from, storyProject(), join(root, 'resources/template'))
saveProject(from, storyProject())
saveChapter(from, 'ch1.ks', CH1.replace('风吹起了窗帘。', '[bgm]\n[se]\n风吹起了窗帘。'), 'utf8-bom')
saveChapter(from, 'ch2.ks', CH2, 'utf8-bom')

const { app, page, logs, shot, works } = await launch({ fresh: true, copy: '补测样例', exe: process.argv[2] })
const dir = join(works, '样例')
const ks = (n: number) => readFileSync(join(dir, `data/scenario/ch${n}.ks`), 'utf8').replaceAll('\r', '')
const proj = () => JSON.parse(readFileSync(join(dir, 'project.krc.json'), 'utf8'))
let bad = 0
const ok = (what: string, v: boolean, more = '') => { if (!v) bad++; console.log(v ? '通过' : '不通过', what, v ? '' : more) }
const saved = async () => { await page.waitForTimeout(700); await page.waitForFunction(() => document.querySelector('.saving')?.textContent === '已保存', undefined, { timeout: 60000 }) }
const nav = async (t: string) => { await page.locator('.nav', { hasText: t }).click(); await page.waitForTimeout(300) }
const toast = async (t: string) => page.locator('.toasts > div', { hasText: t }).first().waitFor({ timeout: 20000 }).then(() => true, () => false)
/** 让系统的选文件窗口直接给出这些文件。 */
const choose = (files: string[]) => app.evaluate(({ dialog }, files) => { dialog.showOpenDialog = (async () => ({ canceled: !files.length, filePaths: files })) as typeof dialog.showOpenDialog }, files)
const openScene = async (t: string) => {
  await nav('故事')
  await page.locator('.react-flow__node', { has: page.locator('strong', { hasText: new RegExp(`^${t}$`) }) }).dblclick()
  await page.waitForSelector('.script')
  await page.waitForTimeout(500)
}
try {
  // 起始页
  await page.waitForSelector('.home-recent footer')
  const foot = await page.locator('.home-recent footer').innerText()
  ok('起始页写着版本', /版本 \d+\.\d+\.\d+/.test(foot), foot)
  await app.evaluate(({ shell }) => { shell.openPath = async (p: string) => { ;(globalThis as any).opened = p; return '' } })
  await page.getByRole('button', { name: '许可说明' }).click()
  await page.waitForTimeout(300)
  const lic = await app.evaluate(() => (globalThis as any).opened as string)
  ok('许可说明指向真实的文件', !!lic && existsSync(lic) && readFileSync(lic, 'utf8').includes('MIT License'), lic)
  await shot('150-home')
  await page.locator('.recent button').first().click()
  await page.waitForSelector('.react-flow__node', { timeout: 60000 })
  await page.waitForTimeout(500)

  // 卡片里当场加音乐、音效
  await openScene('放学后')
  for (const [n, kind, file, name] of [[0, 'bgm', '夏日 片头曲.mp3', '夏日_片头曲'], [1, 'se', '叮.m4a', '叮']] as const) {
    const card = page.locator('.script .card, .script [data-tag]').filter({ hasText: kind === 'bgm' ? '音乐' : '音效' }).first()
    await card.click()
    await page.waitForSelector('.form')
    const sel = page.locator('.form select').filter({ has: page.locator('option', { hasText: '选文件…' }) }).first()
    // 先取消一次：什么都不该变
    const before = ks(1)
    await choose([])
    await sel.selectOption({ label: '＋ 选文件…' })
    await saved()
    ok(`${kind}：取消选文件不改剧本`, ks(1) === before)
    await choose([join(work, '素材', file)])
    await sel.selectOption({ label: '＋ 选文件…' })
    await page.waitForFunction((k) => [...document.querySelectorAll<HTMLSelectElement>('.form select')].some((s) => s.selectedOptions[0]?.textContent?.includes(k)), name, { timeout: 30000 }).catch(() => {})
    await saved()
    await shot(`151-${kind}`)
    ok(`${kind}：选好就用上`, new RegExp(`\\[${kind}[^\\]]*(play|file|storage)="?${name}`).test(ks(1)), ks(1).slice(0, 400))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)
    void n
  }

  // 播放“如果”里的句子
  await openScene('第二天早上')
  const line = page.locator('.script .line', { hasText: '早上好！' }).first()
  await line.click()
  await line.hover()
  await page.waitForTimeout(200)
  await page.getByTitle('从这里播放').first().click()
  ok('说明先当作剧情走到了这里', await toast('当作剧情走到了这里'))
  await page.waitForSelector('.playing, .script .now', { timeout: 40000 }).catch(() => {})
  await page.waitForTimeout(2500)
  await shot('152-if')
  ok('播放时没有报错', !(await page.locator('.toasts').innerText().catch(() => '')).match(/出错|失败/), await page.locator('.toasts').innerText().catch(() => ''))
  // “否则”里的句子也要能播
  const other = page.locator('.script .line', { hasText: '……早。' }).first()
  await other.hover()
  await page.waitForTimeout(200)
  await page.getByTitle('从这里播放').first().click()
  await page.waitForTimeout(2500)
  await shot('153-else')

  // 只拖一张对不上名字的图：放进平时的表情
  const art = join(work, '拖放')
  mkdirSync(art, { recursive: true })
  roleImage(join(art, 'IMG_2041.png'))
  await nav('角色')
  await page.locator('button', { hasText: '阿凛' }).first().click()
  await page.waitForTimeout(300)
  const b = (await page.locator('.face-grid').first().boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, x: b.x + b.width / 2, y: b.y + b.height / 2, data: { items: [], files: [join(art, 'IMG_2041.png')], dragOperationsMask: 1 } })
  await page.waitForTimeout(1500)
  await saved()
  const c = proj().characters.find((x: any) => x.name === '阿凛')
  ok('放进平时的表情，没有多出新表情', !!c.faces.find((f: any) => f.name === c.defaultFace)?.original && c.faces.length === storyProject().characters[1].faces.length, JSON.stringify(c))
  await shot('154-face')
} catch (e) {
  bad++
  console.log('失败', e)
  await shot('fail15').catch(() => {})
} finally {
  console.log(logs.filter((l) => !l.includes('Content-Security')).join('\n'))
  console.log(bad ? `有 ${bad} 项不通过` : '全部通过')
  await app.close()
}
