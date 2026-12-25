// 导出源码时生成的说明、手册和 VS Code 配置。
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { DEBUG_MENU, ideFiles, SCRIPT_ERROR, SCRIPT_WARNING } from '../src/core/ide.ts'
import { addBackground, addCharacter, newProject } from '../src/core/project.ts'
import { LISTED, type Ctx } from '../src/core/tags.ts'

const project = addBackground(addCharacter(newProject('放学后'), '栞')[0], '天台')[0]
const ctx: Ctx = { project, sounds: { bgm: ['日常'], se: [], voice: [] }, scenes: [], file: '' }
const files = ideFiles(ctx)

test('JSON 都读得出来，任务里没有打错的文件名', () => {
  for (const [f, text] of Object.entries(files)) if (/\.(json|code-snippets)$/.test(f)) assert.doesNotThrow(() => JSON.parse(text), f)
  const { tasks } = JSON.parse(files['.vscode/tasks.json']) as { tasks: { args: string[] }[] }
  for (const t of tasks) assert.ok(files[t.args[1].replace('.\\', '')], t.args[1])
  const { recommendations } = JSON.parse(files['.vscode/extensions.json']) as { recommendations: string[] }
  const ext = JSON.parse(files['.vscode/extensions/kag-script/package.json']) as { publisher: string; name: string }
  assert.deepEqual(recommendations, [`${ext.publisher}.${ext.name}`])
})

test('批处理用回车换行，也不带 BOM', () => {
  for (const f of ['运行游戏.bat', '打包.bat']) {
    assert.ok(files[f].startsWith('@echo off\r\n'), f)
    assert.ok(!/[^\r]\n/.test(files[f]), f)
  }
})

test('手册写全了每条指令，列出作品里的名字', () => {
  const book = files['语法手册.md']
  for (const e of LISTED) assert.ok(book.includes(`### ${e.title}\n`), e.title)
  assert.ok(book.includes('角色 栞') && book.includes('天台') && book.includes('日常'))
})

test('片段用作品里真有的名字，花括号和美元号不会被当成占位', () => {
  const all = JSON.parse(files['.vscode/krkr.code-snippets']) as Record<string, { prefix: string[]; body: string[] }>
  assert.deepEqual(all['栞说话'].body, ['【栞】$0'])
  assert.match(all['栞上场或换表情'].body[0], /^\[栞 \$\{1\|.+\|\} \$\{2\|居中,.+\|\}\]$/)
  assert.equal(all['声音：音乐'].body[0], '[bgm play="日常"]')
  assert.equal(all['文字演出：大字'].body[0], '[大字]${1:文字}[正常字]')
  // 例子里的编号、数值和角色作品里没有，不能原样塞进剧本
  for (const [k, v] of Object.entries(all)) assert.doesNotMatch(v.body.join('\n'), /undefined|s_7f3a|s_81bc|栞好感|夕阳下|门铃/, k)
  // 触发词带着括号，先打了 [ 或【 也不会多出一层
  for (const [k, v] of Object.entries(all)) assert.ok(v.prefix.some((p) => p[0] === v.body[0][0] && /[\]】]$/.test(p)), k)
  // 什么素材都还没有的新作品，也给得出能填的写法
  const empty = JSON.parse(ideFiles({ project: newProject('空'), sounds: { bgm: [], se: [], voice: [] }, scenes: [], file: '' })['.vscode/krkr.code-snippets']) as typeof all
  assert.deepEqual([empty['背景与 CG：背景'].body[0], empty['背景与 CG：CG'].body[0], empty['角色：角色'].body[0]].map((x) => x.includes('${1:')), [true, true, true])
  const tricky = ideFiles({ ...ctx, sounds: { ...ctx.sounds, bgm: ['a$1}'] } })
  assert.equal((JSON.parse(tricky['.vscode/krkr.code-snippets']) as typeof all)['声音：音乐'].body[0], '[bgm play="a\\$1\\}"]')
})

test('认得引擎的报错行', () => {
  const m = new RegExp(SCRIPT_ERROR).exec('11:00:50 ch1.ks:Scenario conversion error:ch1.ks(6): a tag without its ]')
  assert.deepEqual(m?.slice(1), ['ch1.ks', '6', 'a tag without its ]'])
  const w = new RegExp(SCRIPT_WARNING).exec('11:30:21 scn: warning: ch1.ks(4): 小雪:Unknown command:没这表情')
  assert.deepEqual(w?.slice(1), ['ch1.ks', '4', '小雪:Unknown command:没这表情'])
})

test('模板里还有要换掉的调试菜单开关', { skip: !existsSync(resolve(import.meta.dirname, '../resources/template')) }, () => {
  assert.ok(readFileSync(join(import.meta.dirname, '../resources/template/main/Config.tjs'), 'utf8').includes(DEBUG_MENU[0]))
})
