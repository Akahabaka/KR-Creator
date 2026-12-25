import assert from 'node:assert/strict'
import { test } from 'node:test'
import { check } from '../src/core/check.ts'
import { addChapter, addDraft, addScene, autoJoin, claimLines, copyScene, getScene, insertAfter, joinPoint, removeScene, renameCharacter, renamePicture, renameValue, sceneEnd, sceneSource, setChoiceTarget, setNext, setSceneSource, splitScene, startsWithLabel, type Docs } from '../src/core/edit.ts'
import { insideIf } from '../src/core/flow.ts'
import { buildEdges, fallsThrough } from '../src/core/graph.ts'
import { applySpeakers, applyTo, draftOf, pasteOf, speakerIn } from '../src/core/import-text.ts'
import { distinct, parseKs, printKs, readTag } from '../src/core/ks.ts'
import { autoLayout, nodeKey } from '../src/core/layout.ts'
import { condText, ENTRIES, findEntry, GROUPS, parseCond, setBare, setText, tagText, type Ctx } from '../src/core/tags.ts'
import { nameProblem, valueProblem } from '../src/core/names.ts'
import { playRequest } from '../src/core/preview.ts'
import { addCharacter, envinit, firstChapterText, newProject } from '../src/core/project.ts'
import { CH1, CH2, storyProject } from './story.ts'

const p = storyProject()
const crlf = (s: string) => s.replace(/\n/g, '\r\n')
const docs = (): Docs => new Map([['ch1.ks', parseKs(crlf(CH1))], ['ch2.ks', parseKs(crlf(CH2))]])
const none = { bgm: [], se: [], voice: [] }
const ctx: Ctx = { project: p, sounds: none, scenes: [{ file: 'ch1.ks', id: '*s_cccc', title: '天台', chapter: '第一章', first: false }], file: 'ch1.ks' }
const tag = (s: string) => readTag(s, 1, ']')!.tag
const errors = (d: Docs) => check(p, d, none).filter((i) => i.level !== 'todo').map((i) => i.text)

test('测试短篇体检没有问题', () => assert.deepEqual(errors(docs()), []))

test('改结尾去处只动那一行', () => {
  const r = { file: 'ch1.ks', scene: '*s_cccc' }
  const out = setNext(docs(), r, { file: 'ch1.ks', id: '*s_bbbb' })
  assert.equal(printKs(out.get('ch1.ks')!), crlf(CH1).replace('[小雪 退场]\r\n[jump storage=ch2.ks target=*s_dddd]', '[小雪 退场]\r\n[jump target=*s_bbbb]'))
  assert.equal(printKs(setNext(out, r, null).get('ch1.ks')!).trimEnd().endsWith('[结束作品]'), true)
})

test('新场景不会被前一场误接，选项可以接过去', () => {
  let d: Docs = new Map([['ch1.ks', parseKs('*a|一\r\n一。\r\n*b|二\r\n二。\r\n')]])
  const [d2, n] = addScene(d, 'ch1.ks', '新', '*a')
  assert.equal(getScene(d2, n)!.title, '新')
  assert.deepEqual(buildEdges(d2).map((e) => [e.from.scene, e.to?.scene]), [['*a', '*b']])
  d = docs()
  d = setChoiceTarget(d, { file: 'ch1.ks', scene: '*s_aaaa' }, 7, 1, { file: 'ch2.ks', id: '*s_dddd' })
  assert.match(printKs(d.get('ch1.ks')!), /\[seladd text="一起走" target=\*s_bbbb\]\r\n\[seladd text="再待会儿" target=\*s_dddd storage=ch2\.ks\]\r\n\[select\]/)
})

test('照样再来一场：内容和去处一样，没有哪一场接到它，原来的那场不变', () => {
  const [d, ref] = copyScene(docs(), { file: 'ch1.ks', scene: '*s_bbbb' })
  const [old, copy] = [getScene(d, { file: 'ch1.ks', scene: '*s_bbbb' })!, getScene(d, ref)!]
  assert.equal(copy.title, '回家路上 副本')
  assert.notEqual(copy.id, old.id)
  assert.deepEqual(copy.blocks.map((b) => b.raw), old.blocks.map((b) => b.raw))
  assert.deepEqual(d.get('ch1.ks')!.scenes.map((s) => s.id), ['*s_aaaa', '*s_bbbb', copy.id, '*s_cccc'])
  assert.equal(buildEdges(d).filter((e) => e.to?.scene === copy.id).length, 0)
  assert.equal(printKs(d.get('ch1.ks')!).replace(/\*\w+\|回家路上 副本\r\n[\s\S]*?(?=\*s_cccc)/, ''), printKs(docs().get('ch1.ks')!))
  // 没写去处、顺着往下走的一场，两份都去原来的下一场
  const flow: Docs = new Map([['ch1.ks', parseKs('*a|甲\r\n一\r\n*b|乙\r\n二')]])
  const [e, twin] = copyScene(flow, { file: 'ch1.ks', scene: '*a' })
  assert.deepEqual(buildEdges(e).map((x) => [x.from.scene, x.to?.scene]), [['*a', '*b'], [twin.scene, '*b']])
  // 文件最后一行没有换行
  assert.match(printKs(copyScene(flow, { file: 'ch1.ks', scene: '*b' })[0].get('ch1.ks')!), /二\r\n\[结束作品\]\r\n\*\w+\|乙 副本\r\n二\r\n\[结束作品\](\r\n)+$/)
})

test('删除场景后，来路留空并能查出来', () => {
  const d = removeScene(docs(), { file: 'ch1.ks', scene: '*s_cccc' })
  assert.deepEqual(errors(d), ['选项“再待会儿”还没有去处'])
  const e = removeScene(docs(), { file: 'ch2.ks', scene: '*s_dddd' })
  assert.equal(sceneEnd(getScene(e, { file: 'ch1.ks', scene: '*s_cccc' })!).kind, 'ending')
})

test('改名会改掉剧本里所有用到的地方，其余不变', () => {
  const d = renameCharacter(docs(), '小雪', '小雨')
  const text = printKs(d.get('ch1.ks')!) + printKs(d.get('ch2.ks')!)
  assert.equal(text, (crlf(CH1) + crlf(CH2)).replaceAll('【小雪', '【小雨').replaceAll('[小雪 ', '[小雨 '))
  const v = renameValue(docs(), '小雪好感', '好感')
  assert.equal(printKs(v.get('ch1.ks')!) + printKs(v.get('ch2.ks')!), (crlf(CH1) + crlf(CH2)).replaceAll('f.小雪好感', 'f.好感'))
})

test('源码里改一个场景，别的场景不动', () => {
  const d = docs()
  const r = { file: 'ch1.ks', scene: '*s_bbbb' }
  const s = sceneSource(getScene(d, r)!, '\r\n')
  assert.equal(printKs(setSceneSource(d, r, s).get('ch1.ks')!), crlf(CH1))
  const out = setSceneSource(d, r, s.replaceAll('\r\n', '\n').replace('那就一起', '一起'))
  assert.equal(printKs(out.get('ch1.ks')!), crlf(CH1).replace('那就一起', '一起'))
})

test('切开场景', () => {
  const [d, r] = splitScene(docs(), { file: 'ch1.ks', scene: '*s_aaaa' }, 4, '后半')
  assert.deepEqual(errors(d), [])
  assert.equal(getScene(d, r)!.blocks[0].raw, '风吹起了窗帘。\r\n')
  assert.equal(buildEdges(d).filter((e) => e.from.scene === '*s_aaaa').length, 1)
})

test('体检能发现常见毛病', () => {
  const bad = parseKs('*a|开头\n[小雪 大哭]\n[小雨 微笑]\n[if exp="f.金钱 > 3"]\n[seladd text=走]\n[select]\n还有一句\n[bgm play="没有"]\n*b|孤儿\n[ev file="没画"]\n')
  const got = errors(new Map([['ch1.ks', bad]]))
  for (const want of ['小雪没有“大哭”这个表情或动作', '不认识的指令“小雨”', '用到了没有登记的数值“金钱”', '选项“走”还没有去处', '选项放在了“如果”里面', '选项后面还有内容', '“如果”没有用“结束如果”收尾', '找不到音乐“没有”', '没有叫“没画”的 CG', '没有任何路线能走到这一场'])
    assert.ok(got.some((g) => g.includes(want)), `应当查出：${want}\n实际：${got.join('\n')}`)
})

test('词典：每条都有分组和示例，示例都能对应到自己', () => {
  assert.equal(new Set(ENTRIES.map((e) => e.id)).size, ENTRIES.length)
  for (const e of ENTRIES) {
    assert.ok(e.group in GROUPS)
    const tags = [...e.example.replaceAll('栞', '小雪').matchAll(/\[[^\]]+\]/g)].map((m) => tag(m[0]))
    assert.ok(tags.some((t) => findEntry(t, ctx)?.id === e.id), `${e.id} 的示例对不上`)
  }
})

test('卡片说明说人话', () => {
  assert.equal(tagText(tag('[eval exp="f.小雪好感 += 2"]'), ctx), '小雪好感 +2')
  assert.equal(setText('f.见过面 = true'), '记下“见过面”')
  assert.equal(condText('f.小雪好感 >= 3'), '小雪好感至少 3')
  assert.equal(parseCond('f.a && f.b'), null)
  assert.equal(tagText(tag('[jump target=*s_cccc cond="f.小雪好感 >= 3"]'), ctx), '天台（当小雪好感至少 3）')
  assert.equal(tagText(tag('[小雪 微笑 居中 trans="淡化"]'), ctx), '微笑 · 居中 · 淡化')
  assert.deepEqual(setBare(tag('[小雪 微笑 居中 time=3]'), ['微笑', '生气'], '生气'), tag('[小雪 生气 居中 time=3]'))
  assert.deepEqual(setBare(tag('[小雪 微笑 time=3]'), ['居中', '靠左'], '靠左'), tag('[小雪 微笑 靠左 time=3]'))
  assert.equal(nameProblem('小 雪') !== '', true)
})

test('粘贴稿子能分出角色、旁白和场景', () => {
  const d = draftOf('第一章 放学后\n小雪：你还没回去吗？\n风吹起了窗帘。\n　　阿凛（笑）: 等等我\n时间：傍晚\n***\n小雪「早上好！」\n旁白：她走了。\n【小雪/？？？】……')
  assert.deepEqual(d.scenes.map((s) => [s.title, s.lines.length]), [['第一章 放学后', 4], ['场景 2', 3]])
  assert.deepEqual(d.speakers, [{ name: '小雪', count: 3 }, { name: '阿凛', count: 1 }])
  assert.deepEqual(applySpeakers(d, new Set(['小雪']))[1].lines, [{ speaker: '小雪', text: '「早上好！」' }, { speaker: null, text: '她走了。' }, { speaker: '小雪', display: '？？？', text: '……' }])
  // 括号里的神态也是作者写的，不能丢；不当成人名的照原文还原
  assert.deepEqual(applySpeakers(d, new Set(['阿凛']))[0].lines, [
    { speaker: null, text: '小雪：你还没回去吗？' }, { speaker: null, text: '风吹起了窗帘。' }, { speaker: '阿凛', text: '（笑）等等我' }, { speaker: null, text: '时间：傍晚' },
  ])
  assert.deepEqual(applySpeakers(d, new Set())[0].lines[2], { speaker: null, text: '阿凛（笑）: 等等我' })
})

test('像标题的句子不会被当成标题丢掉，原文一字不改', () => {
  const titles = (s: string) => draftOf(s).scenes.map((x) => x.title)
  for (const s of ['第一场雪落下来了。', '第一场雪落下来了', '第二节课下课了。', '第一回见面是在天台', '他说：“第一章 写完了。”']) {
    const d = draftOf(`开头。\n${s}\n结尾。`)
    assert.deepEqual(applySpeakers(d, new Set()).map((x) => x.lines.map((l) => l.text)), [['开头。', s, '结尾。']], s)
  }
  assert.deepEqual(titles('第一章　秋\n第一场 放学后\n到了。\n第二幕\n到了。\n第三章归途\n到了。\n# 天台\n到了。\n场景 2：雨夜\n到了。'), ['第一章　秋 第一场 放学后', '第二幕', '第三章归途', '天台', '雨夜'])
  const words = '12:30 出门。\n小雪「早」\n【栞】\n「你还没回去吗？」\n第一场雪落下来了。\n第二场 天台\n***\n到了。'
  assert.deepEqual(applyTo(pasteOf(words).lines, new Set()).map((l) => l.text), words.split('\n'))
  assert.deepEqual(applyTo(pasteOf(words).lines, new Set(['栞']))[2], { speaker: '栞', text: '「你还没回去吗？」' })
  assert.deepEqual(pasteOf(words).speakers.map((s) => s.name), ['小雪', '栞'])
  // 整篇用空格排版的稿子不能卡住
  const t = Date.now()
  draftOf(`小雪${' '.repeat(200000)}你好\n第${' '.repeat(200000)}场\n${'　'.repeat(200000)}到了${' '.repeat(200000)}`)
  assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`)
})

test('复制出来的重复编号会换新的，改一场不连累另一场', () => {
  const twin = parseKs(crlf('*a|一\n甲。\n[jump target=*b]\n*b|二\n乙。\n*a|一\n甲。\n'))
  const d = distinct(twin)
  const ids = d.scenes.map((s) => s.id)
  assert.equal(new Set(ids).size, 3)
  assert.deepEqual(ids.slice(0, 2), ['*a', '*b'])
  assert.equal(printKs(d), printKs(twin).replace(/\*a\|一(?![\s\S]*\*a\|一)/, `${ids[2]}|一`))
  assert.equal(distinct(d), d)
  // 在前一场的源码里贴进后一场：后一场的编号有人指着，换的是贴进来的那份
  const docs = new Map([['c.ks', parseKs(crlf('*a|一\n甲。\n*b|二\n乙。\n'))]])
  const after = setSceneSource(docs, { file: 'c.ks', scene: '*a' }, '*a|一\n甲。\n*b|二\n乙。\n').get('c.ks')!
  assert.equal(after.scenes.length, 3)
  assert.deepEqual([after.scenes[0].id, after.scenes[2].id], ['*a', '*b'])
  assert.notEqual(after.scenes[1].id, '*b')
})

test('标题删空仍是一场，编号那一行没写完整就先不收', () => {
  const docs = new Map([['c.ks', parseKs(crlf('*a|一\n甲。\n*b|二\n乙。\n'))]])
  const r = { file: 'c.ks', scene: '*b' }
  assert.deepEqual(setSceneSource(docs, r, '*b|\n乙。\n').get('c.ks')!.scenes.map((s) => [s.id, s.title]), [['*a', '一'], ['*b', '未命名']])
  for (const s of ['*b\n乙。\n', '乙。\n', '', '乙。\n*b|二\n']) assert.ok(!startsWithLabel(s), s)
  assert.ok(startsWithLabel('*c|二\n乙。\n') && startsWithLabel('\n*c|\n'))
})

test('改名连作者自己写的脚本和图层也改', () => {
  const docs = new Map([['c.ks', parseKs(crlf('[iscript]\nf.好感 = 1; f.好感度 = 2;\n[endscript]\n*a|一\n[eval exp="f.好感 += 1"]\n[iscript]\nif (f.好感 > 1) tf.好感 = 1;\n[endscript]\n[newlay name=x file=约定]\n[ev file=约定]\n'))]])
  const v = printKs(renameValue(docs, '好感', '心意').get('c.ks')!)
  assert.equal(v, printKs(docs.get('c.ks')!).replace('f.好感 = 1; f', 'f.心意 = 1; f').replace('f.好感 +=', 'f.心意 +=').replace('(f.好感 >', '(f.心意 >'))
  assert.equal(printKs(renamePicture(docs, '约定', '雪夜').get('c.ks')!).match(/file=\S*雪夜/g)?.length, 2)
})

test('场内的位置标记：之后的内容还演得到，别处也能跳过来', () => {
  const p = { ...newProject('标记'), chapters: [{ file: 'c.ks', title: '一' }] }
  const d = new Map([['c.ks', parseKs(crlf('*a|一\n[initscene]\n甲。\n[jump target=*mid]\n*b|二\n乙。\n[seladd text="去" target=*c]\n[select]\n*mid\n丙。\n*c|三\n丁。\n[结束作品]\n'))]])
  const s = d.get('c.ks')!.scenes
  assert.ok(fallsThrough(s[1].blocks))
  assert.equal(sceneEnd(s[1]).kind, 'fall')
  const edges = buildEdges(d)
  assert.deepEqual(edges.map((e) => [e.from.scene, e.to?.scene, e.kind]), [['*a', '*b', 'jump'], ['*b', '*c', 'choice'], ['*b', '*c', 'next']])
  assert.deepEqual(check(p, d, { bgm: [], se: [], voice: [] }).filter((i) => i.level !== 'todo'), [])
  // 从头预览到第三场，要走得过去
  assert.ok(playRequest(d, 'c.ks', '*c', 0).files['c.ks'].includes('*mid'))
})

test('英文名不分大小写；和引擎指令撞名的起不了，旧作品里有就报错', () => {
  for (const n of ['Alice', '小A', 'KTV', 'Selina']) assert.equal(nameProblem(n), '', n)
  for (const n of ['L', 's', 'R', 'Link', 'Wait', 'BGM', 'Voice']) assert.notEqual(nameProblem(n), '', n)
  assert.equal(valueProblem('link'), '')
  for (const n of ['if', 'Class', 'void']) assert.notEqual(valueProblem(n), '', n)
  const [p] = addCharacter(addCharacter(newProject('名字'), 'Alice')[0], 'Link')
  assert.deepEqual(check(p, new Map([['ch1.ks', parseKs(crlf('*a|一\n[initscene]\n好。\n'))]]), { bgm: [], se: [], voice: [] }).filter((i) => i.panel === 'roles').map((i) => i.level), ['error'])
  assert.match(envinit(p), /"Alice"\.toLowerCase\(\) => %\[/)
})

test('稿子导入空作品时直接从开场写起，之后接在后面', () => {
  const draft = [{ title: '放学后', lines: [{ speaker: '小雪', text: '你还没回去吗？' }] }, { title: '第二天', lines: [{ speaker: null, text: '天很蓝。' }] }]
  const [d, at] = addDraft(new Map([['ch1.ks', parseKs(firstChapterText('*s_aaaa'))]]), 'ch1.ks', draft)
  assert.equal(at.scene, '*s_aaaa')
  const id = d.get('ch1.ks')!.scenes[1].id
  assert.equal(printKs(d.get('ch1.ks')!), crlf(`*s_aaaa|放学后\n[initscene]\n【小雪】你还没回去吗？\n\n${id}|第二天\n天很蓝。\n[结束作品]\n\n`))
  const [more] = addDraft(d, 'ch1.ks', draft)
  assert.deepEqual(more.get('ch1.ks')!.scenes.map((s) => s.title), ['放学后', '第二天', '放学后', '第二天'])
  assert.equal(sceneEnd(more.get('ch1.ks')!.scenes[1]).kind, 'ending')
})

test('节点图自动排版：不重叠，箭头朝右', () => {
  const d = docs()
  const nodes = [...d].flatMap(([file, x]) => x.scenes.map((s) => ({ file, scene: s.id })))
  const edges = buildEdges(d)
  const pos = autoLayout(nodes, edges, new Map())
  for (const e of edges) assert.ok(pos.get(nodeKey(e.from))!.x < pos.get(nodeKey(e.to!))!.x)
  const at = [...pos.values()]
  at.forEach((a, i) => at.slice(i + 1).forEach((b) => assert.ok(a.x !== b.x || Math.abs(a.y - b.y) >= 120)))
})

test('没登记的名字：认得出人名，不乱认句子', () => {
  assert.deepEqual(speakerIn('老师：上课了。'), { name: '老师', rest: '上课了。' })
  assert.deepEqual(speakerIn('老师:'), { name: '老师', rest: '' })
  for (const s of ['时间：傍晚', '她轻轻地说：走吧', '牌子上写着：禁止入内', '规则：不许回头', 'https://example.com', '他想，好吧：算了', '没有冒号', '：开头', '第一：先活下来'])
    assert.equal(speakerIn(s), null, s)
})

test('体检提醒写了“名字：”却没建角色的句子，新建后一起认出来', () => {
  const src = '*a|开头\n老师：上课了。\n风停了。\n老师：坐好[大字]。\n小雪：到！\n他轻声念出的那句话：再见\n[jump storage=title.ks target=*title]\n'
  const docs: Docs = new Map([['ch1.ks', parseKs(src)]])
  const got = errors(docs).filter((x) => x.includes('还是旁白'))
  assert.equal(got.length, 3, got.join('\n'))
  assert.ok(got.some((x) => x.startsWith('“小雪：”')))
  const { docs: next, count } = claimLines(docs, '老师')
  assert.equal(count, 2)
  assert.equal(printKs(next.get('ch1.ks')!), src.replace('老师：上课了', '【老师】上课了').replace('老师：坐好', '【老师】坐好'))
  assert.equal(claimLines(docs, '没人').docs, docs)
})

test('新场景：直线故事自动接上，有分支时留给作者', () => {
  const q = newProject('测')
  const one: Docs = new Map([['ch1.ks', parseKs(firstChapterText('*s_aaaa'))]])
  const start = { file: 'ch1.ks', scene: '*s_aaaa' }
  const [made, second] = addScene(one, 'ch1.ks', '第二场')
  assert.deepEqual(joinPoint(q, made, second), start)
  const [two, prev] = autoJoin(q, made, second)
  assert.deepEqual(prev, start)
  assert.deepEqual(buildEdges(two).map((e) => [e.from.scene, e.to!.scene, e.kind]), [['*s_aaaa', second.scene, 'jump']])
  assert.equal(check(q, two, none).some((i) => i.lost), false)
  // 新章节也接得上
  const [p2, withCh, third] = addChapter(q, two, '第二章')
  const [three] = autoJoin(p2, withCh, third)
  assert.equal(check(p2, three, none).some((i) => i.lost), false)
  // 起了结局名的不动
  const named = new Map([['ch1.ks', parseKs(firstChapterText('*s_aaaa').replace('[结束作品]', '[结束作品 name="完"]'))]])
  const [n1, r1] = addScene(named, 'ch1.ks', '番外')
  assert.equal(autoJoin(q, n1, r1)[1], null)
  // 有选项之后不猜，体检会提醒
  const fork = new Map([['ch1.ks', parseKs('*a|开头\n要走吗？\n[seladd text=走 target=*b]\n[seladd text=留 target=*c]\n[select]\n*b|走\n走了。\n[结束作品]\n*c|留\n留下。\n[结束作品]\n')]])
  const [f1, r2] = addScene(fork, 'ch1.ks', '尾声')
  const [f2, no] = autoJoin(q, f1, r2)
  assert.equal(no, null)
  assert.equal(f2, f1)
  assert.equal(check(q, f2, none).filter((i) => i.lost).length, 1)
  // 选项还没填去处也一样：后面留着的收尾演不到，不能拿来接
  const open = new Map([['ch1.ks', parseKs('*a|开头\n要走吗？\n[seladd text=""]\n[select]\n[结束作品]\n')]])
  const [o1, r3] = addScene(open, 'ch1.ks', '尾声')
  assert.equal(autoJoin(q, o1, r3)[1], null)
})

test('在两场中间插一场，后面的不会断', () => {
  const docs: Docs = new Map([['ch1.ks', parseKs('*a|一\n甲。\n[jump target=*b]\n*b|二\n乙。\n[结束作品]\n')]])
  const [d, mid] = insertAfter(docs, { file: 'ch1.ks', scene: '*a' }, '中间')
  assert.deepEqual(buildEdges(d).map((e) => [e.from.scene, e.to!.scene]), [['*a', mid.scene], [mid.scene, '*b']])
  // 顺着往下走的也一样
  const flow: Docs = new Map([['ch1.ks', parseKs('*a|一\n甲。\n*b|二\n乙。\n[结束作品]\n')]])
  const [e, m2] = insertAfter(flow, { file: 'ch1.ks', scene: '*a' }, '中间')
  assert.deepEqual(buildEdges(e).map((x) => [x.from.scene, x.to!.scene]), [['*a', m2.scene], [m2.scene, '*b']])
})

test('“如果”的每一支都有去处，就算说完了', () => {
  const blocks = (s: string) => parseKs(`*a|x\n${s}\n`).scenes[0].blocks
  assert.equal(fallsThrough(blocks('[if exp="f.好感 > 1"]\n[jump target=*b]\n[else]\n[jump target=*c]\n[endif]')), false)
  assert.equal(fallsThrough(blocks('[if exp="f.好感 > 1"]\n[jump target=*b]\n[endif]')), true)
  assert.equal(fallsThrough(blocks('[if exp="f.好感 > 1"]\n[jump target=*b]\n[elsif exp="f.好感 > 0"]\n还没走\n[else]\n[jump target=*c]\n[endif]')), true)
  assert.equal(fallsThrough(blocks('[if exp="f.好感 > 1"]\n[jump target=*b cond="f.x"]\n[else]\n[jump target=*c]\n[endif]')), true)
  const inIf = blocks('甲。\n[if exp="f.x"]\n乙。\n[endif]\n丙。')
  assert.deepEqual(inIf.map((_, i) => insideIf(inIf, i)), [false, false, true, true, false])
  // 里面的去处不是整场的去处，改“接下来”不能动到它
  assert.equal(sceneEnd(parseKs('*a|x\n[if exp="f.好感 > 1"]\n[jump target=*b]\n[else]\n[jump target=*c]\n[endif]\n').scenes[0]).kind, 'stop')
})

test('数值名、没设条件、演不到的内容、没改的提示句', () => {
  for (const n of ['去过天台？', '好感（栞）', '栞·好感', '栞-好感', '栞 好感', '']) assert.notEqual(valueProblem(n), '', n)
  for (const n of ['栞好感', '去过_天台2', 'flag']) assert.equal(valueProblem(n), '', n)
  const src = '*a|开头\n[if exp="true"]\n在。\n[endif]\n[结束作品]\n后面还有。\n*b|二\n在这里写下第一句话。\n[jump target=*a]\n[小雪 微笑]\n'
  const got = errors(new Map([['ch1.ks', parseKs(src)]]))
  for (const want of ['“如果”还没设置条件', '“结束作品”后面还有内容', '“去别的场景”后面还有内容', '自带的提示句还没改']) assert.ok(got.some((g) => g.includes(want)), `${want}\n${got.join('\n')}`)
  // 位置标记后面能从别处跳到，不算演不到
  assert.ok(!errors(new Map([['ch1.ks', parseKs('*a|开头\n甲。\n[jump target=*in]\n*in\n乙。\n[结束作品]\n')]])).some((g) => g.includes('后面还有内容')))
})
