// 作品文件夹的读写（用真实模板，在临时目录里）。
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { layout } from '../src/core/box.ts'
import { folderName, RESERVED } from '../src/core/names.ts'
import { addBackground, addCharacter, configTjs, newProject, originalsOf, parseProject, settingsTjs, type Project } from '../src/core/project.ts'
import { ENTRIES } from '../src/core/tags.ts'
import { DEBUG_MENU } from '../src/core/ide.ts'
import { setFonts, turned, withoutMeta } from '../src/main/imaging.ts'
import { backup, createProject, openProject, outdated, refuseNewer, renderCharacter, repair, saveChapter, saveProject, upgrade } from '../src/main/project.ts'

const res = resolve(import.meta.dirname, '../resources')
const skip = !existsSync(join(res, 'template'))
/** 安装程序、压缩包和网盘都可能丢掉空文件夹。 */
const dropEmpty = (dir: string) => {
  for (const f of readdirSync(dir)) if (statSync(join(dir, f)).isDirectory()) dropEmpty(join(dir, f))
  if (!readdirSync(dir).length) rmdirSync(dir)
}

test('作品名变成文件夹名：引擎读不了的 & 换成全角，别的符号照旧', () => {
  assert.equal(folderName('你&我 (100%) ^试!'), '你＆我 (100%) ^试!')
  assert.equal(folderName(' 什么？: "a/b" <c>. '), '什么？ ab c')
  assert.equal(folderName('...'), '')
})

test('空文件夹丢了也能新建、打开和加角色', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 测试 '))
  try {
    const template = join(box, '模板')
    cpSync(join(res, 'template'), template, { recursive: true })
    dropEmpty(template)
    assert.ok(!existsSync(join(template, 'fgimage')))
    const dir = join(box, '我的作品')
    const made = createProject(dir, '我的作品', template)
    const [p, c] = addCharacter(made.project, '小雪')
    renderCharacter(dir, p, c, template)
    saveProject(dir, p)
    assert.ok(readdirSync(join(dir, 'data/fgimage')).length > 0)

    rmSync(join(dir, 'data/fgimage'), { recursive: true })
    dropEmpty(dir)
    const again = openProject(dir)
    renderCharacter(dir, again.project, c, template)
    assert.ok(readdirSync(join(dir, 'data/fgimage')).length > 0)
    assert.equal(JSON.parse(readFileSync(join(dir, 'project.krc.json'), 'utf8')).characters[0].name, '小雪')
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})

test('软件升级后更新作品里的引擎文件，不碰用户写的东西', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 升级 '))
  try {
    const template = join(res, 'template')
    const dir = join(box, '老作品')
    const { project } = createProject(dir, '老作品', template)
    assert.equal(outdated(dir, template), false)
    const at = (f: string) => join(dir, 'data', f)
    const fresh = readFileSync(at('main/krc.tjs'), 'utf8')
    const mine = { 'main/custom.tjs': '// 我的代码', 'main/custom_world.tjs': '// 我的设定', 'scenario/custom_macro.ks': '; 我的指令', 'scenario/ch1.ks': '*s_aaaa|开场\r\n我的剧本。\r\n' }
    for (const [f, s] of Object.entries(mine)) writeFileSync(at(f), s)
    writeFileSync(at('main/krc.tjs'), '// 旧的')
    writeFileSync(at('main/krc_version.txt'), 'old')
    // 自己换过的界面图，和源码工程里的“调试”菜单
    const picture = readdirSync(at('image')).find((f) => f.endsWith('.png'))!
    writeFileSync(at(`image/${picture}`), '我换的图')
    writeFileSync(at('main/Config.tjs'), readFileSync(at('main/Config.tjs'), 'utf8').replace(...DEBUG_MENU))
    assert.equal(outdated(dir, template), true)
    upgrade(dir, project, template)
    assert.equal(outdated(dir, template), false)
    assert.equal(readFileSync(at('main/krc.tjs'), 'utf8'), fresh)
    assert.equal(readFileSync(join(dir, '.krc/replaced/旧版/main/krc.tjs'), 'utf8'), '// 旧的')
    assert.equal(readFileSync(join(dir, `.krc/replaced/旧版/image/${picture}`), 'utf8'), '我换的图')
    assert.deepEqual(readdirSync(join(dir, '.krc/replaced/旧版')).sort(), ['image', 'main', 'scenario', 'system'], '没改过的不用留底')
    assert.ok(readFileSync(at('main/Config.tjs'), 'utf8').includes(DEBUG_MENU[1]))
    for (const [f, s] of Object.entries(mine)) assert.equal(readFileSync(at(f), 'utf8'), s, f)
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})

test('在别的编辑器里加的剧本，打开时收成一章', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 加章 '))
  try {
    const dir = join(box, '作品')
    assert.deepEqual(createProject(dir, '作品', join(res, 'template')).added, [])
    const at = (f: string) => join(dir, 'data/scenario', f)
    writeFileSync(at('第三章.ks'), '*s3|雨天\r\n[initscene]\r\n下雨了。\r\n[结束作品]\r\n')
    writeFileSync(at('ch2.ks'), '*s2|放学\r\n放学了。\r\n[jump storage=第三章.ks target=*s3]\r\n')
    writeFileSync(at('my_macro.ks'), '[macro name=试试][endmacro]\r\n[return]\r\n')
    const list = readFileSync(at('!scnlist.txt'), 'utf8')
    writeFileSync(at('!scnlist.txt'), `${list}第三章.ks\r\n`)
    assert.deepEqual(openProject(dir).added, ['第三章.ks', 'ch2.ks'], '照作者排的次序')
    writeFileSync(at('!scnlist.txt'), list)
    const o = openProject(dir)
    assert.deepEqual(o.added, ['ch2.ks', '第三章.ks'])
    assert.deepEqual(o.project.chapters.map((c) => c.title), ['第一章', 'ch2', '第三章'])
    saveProject(dir, o.project)
    assert.match(readFileSync(at('!scnlist.txt'), 'utf8'), /ch1\.ks\r\nch2\.ks\r\n第三章\.ks/)
    assert.deepEqual(openProject(dir).added, [])
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})

test('新作品默认是素颜外观，对话框有下方和铺满两种摆法', () => {
  const p = newProject('测试')
  assert.equal(p.theme.id, 'plain')
  for (const id of ['plain', 'kagex', 'campus', 'noir'] as const) {
    const { bottom, full } = layout(id)
    assert.ok(bottom.top >= 1080 * 0.6, `${id} 下方的对话框只占画面下部`)
    assert.ok(full.height >= 1080 * 0.9 && full.top + full.height <= 1080, `${id} 铺满时盖住画面又不出界`)
    assert.ok(settingsTjs({ ...p, theme: { ...p.theme, id } }).includes(`"height" => ${full.height}`))
  }
})

test('软件里能插入的指令，作品模板里都有', { skip }, () => {
  const macros = new Set([...readFileSync(join(res, 'template/scenario/krc_macro.ks'), 'utf8').matchAll(/\[macro name=([^\s\]]+)/g)].map((m) => m[1]))
  for (const n of ['对话框铺满', '对话框下方', '翻页']) {
    assert.ok(macros.has(n), n)
    assert.ok(RESERVED.has(n), `${n} 不能拿来当角色名`)
    assert.ok(ENTRIES.some((e) => e.title === n), `${n} 在插入菜单里`)
  }
})

test('换主题会换掉正文的粗细和行距', { skip }, () => {
  const old = readFileSync(join(res, 'template/main/Config.tjs'), 'utf8')
  const p = newProject('测试')
  const read = (id: 'plain' | 'campus') => {
    const s = configTjs(old, { ...p, theme: { ...p.theme, id } })
    return [/^;defaultBold = (\w+);/m, /^;defaultLineSpacing = (\d+);/m].map((r) => r.exec(s)?.[1])
  }
  assert.deepEqual(read('plain'), ['false', '14'])
  assert.deepEqual(read('campus'), ['true', '5'])
  assert.match(old, /^;debugMenu\.visible = false;/m, '玩家不该看到调试菜单')
  assert.ok(!/^;(fontName|userFace) = .*JP/m.test(old), '正文和历史记录不能用日文字体')
})

test('动过手脚或坏掉的设定不会被当真', () => {
  const p = addBackground(addCharacter(newProject('试'), '小雪')[0], '教室')[0]
  const read = (change: (q: Project) => void) => {
    const q = structuredClone(p)
    change(q)
    return parseProject(JSON.stringify(q))
  }
  assert.deepEqual(read(() => {}), p)
  assert.equal(read((q) => (q.backgrounds[0].id = '../../b01')), null)
  assert.equal(read((q) => (q.characters[0].id = 'c01/../x')), null)
  assert.equal(read((q) => (q.characters[0].faces[0].original = '..\\..\\x.png')), null)
  assert.equal(read((q) => q.pictures.push({ name: '../../封面' })), null)
  assert.equal(read((q) => (q.theme.titlePicture = '../x')), null)
  assert.equal(read((q) => (q.chapters[0].file = '../ch1.ks')), null)
  assert.equal(read((q) => (q.chapters = [])), null)
  for (const bad of ['', '\0\0\0', '[]', 'null', '{"format":1}']) assert.equal(parseProject(bad), null)
})

test('设定坏了、剧本丢了，从备份里找回来；中途断过的更新不盖掉作者改的', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 找回 '))
  try {
    const template = join(res, 'template')
    const dir = join(box, '作品')
    const { project } = createProject(dir, '作品', template)
    project.chapters.push({ file: 'ch2.ks', title: '第二章' }, { file: 'ch3.ks', title: '第三章' })
    saveChapter(dir, 'ch2.ks', '*b|第二场\n雪停了。\n', 'utf8-bom')
    saveProject(dir, project)
    backup(dir)
    writeFileSync(join(dir, 'project.krc.json'), Buffer.alloc(200))
    writeFileSync(join(dir, 'data/scenario/ch2.ks'), Buffer.alloc(40))
    const o = openProject(dir)
    assert.equal(o.project.title, '作品')
    assert.match(o.files['ch2.ks'].text, /雪停了/)
    assert.deepEqual(o.project.chapters.map((c) => c.file), ['ch1.ks', 'ch2.ks'])
    assert.equal(o.notes.length, 3)
    assert.ok(readdirSync(join(dir, '.krc')).some((f) => f.startsWith('坏掉的设定')))
    saveProject(dir, o.project)
    assert.deepEqual(openProject(dir).notes, [])

    const at = (v: string) => writeFileSync(join(dir, 'data/main/krc_version.txt'), v)
    at('99.0.0-0123456789abcdef')
    assert.throws(() => refuseNewer(dir, template), /请先升级软件/)
    // 想把留底写到外面去的版本号不认
    at('../../../外面')
    writeFileSync(join(dir, 'data/scenario/macro.ks'), '; 作者改过')
    // 一个表情丢了原图，另一个还是占位：更新照样做完
    const [p, c] = addCharacter(o.project, '小雪')
    c.faces[0].original = '不见了.png'
    assert.deepEqual(upgrade(dir, p, template), ['小雪'])
    assert.ok(!existsSync(join(box, '外面')))
    const kept = join(dir, '.krc/replaced/旧版/scenario/macro.ks')
    assert.equal(readFileSync(kept, 'utf8'), '; 作者改过')
    at('旧版')
    upgrade(dir, p, template)
    assert.equal(readFileSync(kept, 'utf8'), '; 作者改过')
    assert.ok(!outdated(dir, template))
    assert.deepEqual(repair(dir, p, template), ['小雪'])
    assert.deepEqual(originalsOf(p), ['不见了.png'])
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})

test('给别人的图去掉拍摄信息，手机竖拍的认得出要转', () => {
  const seg = (m: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255]), body])
  const exif = (turn: number) => seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0', 'latin1'), Buffer.from([turn, 0, 0, 0, 0, 0, 0, 0])]))
  const rest = Buffer.concat([seg(0xe0, Buffer.from('JFIF')), seg(0xda, Buffer.from('x')), Buffer.from([1, 0xff, 0, 0xe1, 2, 0xff, 0xd9])])
  const jpg = (turn: number) => Buffer.concat([Buffer.from([0xff, 0xd8]), exif(turn), rest])
  assert.deepEqual([1, 6].map((n) => turned(jpg(n))), [false, true])
  assert.deepEqual(withoutMeta(jpg(6)), Buffer.concat([Buffer.from([0xff, 0xd8]), rest]))
  const piece = (type: string, body: string) => Buffer.concat([Buffer.from([0, 0, 0, body.length]), Buffer.from(type + body, 'latin1'), Buffer.alloc(4)])
  const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert.deepEqual(withoutMeta(Buffer.concat([head, piece('IHDR', 'a'), piece('tEXt', 'prompt'), piece('IEND', '')])), Buffer.concat([head, piece('IHDR', 'a'), piece('IEND', '')]))
})
