import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addScene, getScene, setNext, type Docs } from '../src/core/edit.ts'
import { parseKs, printKs } from '../src/core/ks.ts'
import { playRequest, wholeStory } from '../src/core/preview.ts'
import { addBackground, addCharacter, firstChapterText, newProject } from '../src/core/project.ts'
import { earlier, EMPTY, entrance, frameOf, freeSpot, lateStaging, liftStaging, runnable, setBody, stageAt, stageBefore, type PaperRow } from '../src/core/stage.ts'

const at = { file: 'ch1.ks', scene: '*a' }
const docsOf = (text: string): Docs => new Map([['ch1.ks', parseKs(text)]])
const out = (d: Docs) => printKs(d.get('ch1.ks')!)
const lines = (text: string) => parseKs(`*x|x\n${text}`).scenes[0].blocks
const story = () => {
  let p = newProject('试')
  p = addBackground(p, '教室')[0]
  p = addBackground(p, '屋顶')[0]
  p = addCharacter(p, '栞')[0]
  return addCharacter(p, '小雨')[0]
}

test('新作品的稿纸是空的，头尾藏在外面', () => {
  const s = parseKs(firstChapterText('*a')).scenes[0]
  const f = frameOf(s, true)
  assert.deepEqual([f.head.length, f.body.length, f.tail.length], [1, 0, 1])
  assert.equal(frameOf(s, false).head.length, 0)
})

test('写什么、全删掉，头尾都还在', () => {
  let d = docsOf(firstChapterText('*a').replaceAll('\r\n', '\n'))
  d = setBody(d, at, lines('你好。\n'))
  assert.equal(out(d), '*a|开场\n[initscene]\n你好。\n[结束作品]\n')
  d = setBody(d, at, [])
  assert.equal(out(d), '*a|开场\n[initscene]\n[结束作品]\n')
  d = setNext(setBody(addScene(d, 'ch1.ks', '二')[0], at, lines('甲')), at, { file: 'ch1.ks', id: '*z' })
  assert.match(out(d), /^\*a\|开场\n\[initscene\]\n甲\n\[jump target=\*z\]\n/)
})

test('以选项收尾就没有尾巴，选项删掉以后补回结束', () => {
  const choice = '[seladd text=走 target=*b]\n[select]\n'
  let d = docsOf('*a|一\n甲\n[jump target=*b]\n*b|二\n乙\n')
  d = setBody(d, at, lines(`甲\n${choice}`))
  assert.equal(out(d), `*a|一\n甲\n${choice}*b|二\n乙\n`)
  d = setBody(d, at, lines('甲\n'))
  assert.equal(out(d), '*a|一\n甲\n[结束作品]\n*b|二\n乙\n')
  // 本来就顺着往下走的不加东西；最后一场没有去处才补
  const old = docsOf('*a|一\n甲\n*b|二\n乙')
  assert.equal(out(setBody(old, at, lines('丙\n'))), '*a|一\n丙\n*b|二\n乙')
  assert.equal(out(setBody(old, { file: 'ch1.ks', scene: '*b' }, lines('丙'))), '*a|一\n甲\n*b|二\n丙\n[结束作品]\n')
})

test('给引擎的剧本缺头少尾时会补上，本来齐全的原样不动', () => {
  const whole = parseKs('*a|一\n[initscene]\n甲\n[结束作品]\n')
  assert.equal(runnable(whole, true), whole)
  const d = docsOf('*a|开场\n【栞】你是谁？\n[栞 平静 居中]\n[教室 白天]\n')
  assert.equal(printKs(runnable(d.get('ch1.ks')!, true)), '*a|开场\n[initscene]\n【栞】你是谁？\n[栞 平静 居中]\n[教室 白天]\n[结束作品]\n')
  assert.match(playRequest(d, 'ch1.ks', '*a', 0).files['ch1.ks'], /^\*a\|开场\n\[initscene\]\n/)
  const two: Docs = new Map([['ch1.ks', parseKs('*a|一\n甲\n[jump storage=ch2.ks]\n')], ['ch2.ks', parseKs('*b|二\n乙\n')]])
  const all = wholeStory(two, 'ch1.ks')
  assert.ok(all['ch1.ks'].includes('[initscene]') && !all['ch2.ks'].includes('[initscene]'))
})

test('算得出演到某一句时的画面', () => {
  const p = story()
  const d = docsOf('*a|一\n第一句。\n[教室 黄昏]\n[栞 微笑 靠左]\n第二句。\n[屋顶]\n[栞 难过]\n[小雨 靠右]\n第三句。\n[ev file="画"]\n[栞 退场]\n第四句。\n[ev hide]\n[jump target=*b]\n*b|二\n第五句。\n')
  const see = (n: number, scene = '*a') => {
    const s = stageAt(p, d, { file: 'ch1.ks', scene }, n)
    return [s.background && `${s.background.name}${s.background.time}`, s.picture, ...s.actors.map((a) => `${a.name}${a.face}${a.position}`)]
  }
  assert.deepEqual(see(0), [null, null])
  assert.deepEqual(see(1), ['教室黄昏', null])
  assert.deepEqual(see(3), ['教室黄昏', null, '栞微笑靠左'])
  assert.deepEqual(see(7), ['屋顶黄昏', null, '栞难过靠左', '小雨平静靠右'])
  assert.deepEqual(see(10), ['屋顶黄昏', '画', '小雨平静靠右'])
  assert.deepEqual(see(0, '*b'), ['屋顶黄昏', null, '小雨平静靠右'])
})

test('“如果”的几支各算各的，出来后按第一支', () => {
  const p = story()
  const d = docsOf('*a|一\n[教室]\n[if exp="f.x"]\n[栞]\n甲。\n[else]\n[小雨]\n乙。\n[endif]\n丙。\n')
  const who = (n: number) => stageAt(p, d, at, n).actors.map((a) => a.name)
  assert.deepEqual([who(3), who(6), who(8)], [['栞'], ['小雨'], ['栞']])
  // 自己接回自己也不会没完没了
  assert.deepEqual(stageAt(p, docsOf('*a|一\n[栞]\n甲。\n[jump target=*b]\n*b|二\n乙。\n[jump target=*a]\n'), at, 0).actors.length, 1)
})

test('排在后面的背景和人物能一下提到那句前面', () => {
  const p = story()
  const d = docsOf('*a|一\n前面。\n\n【栞】你是谁？\n[栞 平静 居中]\n[教室 白天]\n后面。\n')
  assert.equal(lateStaging(getScene(d, at)!.blocks, 1, p).length, 2)
  assert.equal(out(liftStaging(d, at, 1, p)), '*a|一\n前面。\n\n[教室 白天]\n[栞 平静 居中]\n【栞】你是谁？\n后面。\n')
  // 前面已经站着人时，背景排到人前面；最后一行没有换行也不会粘在一起
  const e = docsOf('*a|一\n[小雨 靠左]\n你好。\n[教室 白天]')
  assert.equal(out(liftStaging(e, at, 1, p)), '*a|一\n[教室 白天]\n[小雨 靠左]\n你好。\n')
  assert.equal(lateStaging(getScene(docsOf('*a|一\n你好。\n[栞 退场]\n'), at)!.blocks, 0, p).length, 0)
})

test('稿纸记着藏起来的去处：正文改成什么样都不会弄丢', () => {
  const src = '*a|一\n甲\n[if exp="f.x"]\n乙\n[endif]\n[jump target=*c]\n*b|二\n丙\n[结束作品]\n*c|三\n丁\n[结束作品 name="真结局"]\n'
  let d = docsOf(src)
  const was = frameOf(getScene(d, at)!, true)
  assert.equal(was.tail.length, 1)
  // 删掉“结束如果”，再打几个字，再贴回来
  d = setBody(d, at, lines('甲\n[if exp="f.x"]\n乙\n'), was)
  d = setBody(d, at, lines('甲\n[if exp="f.x"]\n乙乙\n'), was)
  assert.match(out(d), /乙乙\n\[jump target=\*c\]\n\*b/)
  d = setBody(d, at, lines('甲\n[if exp="f.x"]\n乙\n[endif]\n'), was)
  assert.equal(out(d), src)
  // 插入选项再删掉
  const choice = '[seladd text=走 target=*b]\n[select]\n'
  d = setBody(d, at, lines(`甲\n${choice}`), was)
  assert.match(out(d), /^\*a\|一\n甲\n\[seladd text=走 target=\*b\]\n\[select\]\n\*b/)
  assert.match(out(setBody(d, at, lines('甲\n'), was)), /^\*a\|一\n甲\n\[jump target=\*c\]\n\*b/)
  const c = { file: 'ch1.ks', scene: '*c' }
  const end = frameOf(getScene(d, c)!, false)
  assert.match(out(setBody(setBody(d, c, lines(choice), end), c, lines('丁\n'), end)), /丁\n\[结束作品 name="真结局"\]\n$/)
})

test('中间有跳转和位置标记时，结尾的去处照样留着', () => {
  const d = docsOf('*a|一\n甲\n[jump target=*b]\n*in\n丙\n[jump target=*c]\n*b|二\n乙\n')
  const f = frameOf(getScene(d, at)!, true)
  const body = f.body.map((b) => (b.raw === '丙\n' ? lines('丙丙\n')[0] : b))
  assert.match(out(setBody(d, at, body)), /丙丙\n\[jump target=\*c\]\n\*b/)
})

test('在没写去处的最后一场后面加新场景，不会演进新场景', () => {
  const d = addScene(docsOf('*a|一\n甲'), 'ch1.ks', '二')[0]
  assert.match(out(d), /^\*a\|一\n甲\n\[结束作品\]\n/)
})

test('开头演了东西才清空画面，也算没清；别的章节预览和从头玩一样', () => {
  assert.match(printKs(runnable(parseKs('*a|一\n甲\n[initscene]\n乙\n[结束作品]\n'), true)), /^\*a\|一\n\[initscene\]\n甲\n\[initscene\]\n/)
  assert.match(printKs(runnable(parseKs('*a|一\n; 备注\n[initscene]\n乙\n[结束作品]\n'), true)), /^\*a\|一\n; 备注\n\[initscene\]\n乙/)
  const two: Docs = new Map([['ch1.ks', parseKs('*a|一\n甲\n[jump storage=ch2.ks]\n')], ['ch2.ks', parseKs('*b|二\n乙\n')]])
  assert.equal(playRequest(two, 'ch1.ks', '*a', 0, 'ch1.ks').files['ch2.ks'], wholeStory(two, 'ch1.ks')['ch2.ks'])
  assert.ok(playRequest(two, 'ch2.ks', '*b', 0, 'ch1.ks').files['ch2.ks'].includes('[initscene]'))
})

test('几百场接在一起，算画面也不卡', () => {
  const n = 400
  const d = docsOf(Array.from({ length: n }, (_, i) => `*s${i}|${i}\n第 ${i} 场。\n[jump target=*s${i + 1}]\n`).join('') + `*s${n}|完\n完。\n[结束作品]\n`)
  const p = story()
  const t = performance.now()
  for (let i = 0; i < 20; i++) stageAt(p, d, { file: 'ch1.ks', scene: `*s${n}` }, 0)
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`)
})

test('先写台词再加画面：背景放到第一句前面，人放到开口之前', () => {
  const p = story()
  const rows = (s: string): PaperRow[] => s.split(',').map((x) => ({ line: !x.startsWith('['), blank: !x, speaker: x === '栞' || x === '小雨' ? x : null, opens: x === '[if' }))
  const bg = { name: '教室', attrs: [] }
  const who = (name: string) => ({ name, attrs: [] })
  const lit = { ...EMPTY, background: { id: 'b01', name: '教室', time: '白天' } }
  // 写了“你是谁？”，回车，再点背景、角色
  assert.equal(earlier(rows('栞,'), 1, bg, EMPTY, p), 0)
  assert.equal(earlier(rows('[教室,栞,'), 2, who('栞'), lit, p), 1)
  // 已经有背景，就是要在这里换地方
  assert.equal(earlier(rows('[教室,栞,'), 2, bg, lit, p), 2)
  // 旁白、栞、旁白之后让栞上场：放到第一次开口之前；没说过话的就在这里上场
  assert.equal(earlier(rows('旁白,栞,旁白,栞,'), 4, who('栞'), EMPTY, p), 1)
  assert.equal(earlier(rows('旁白,栞,'), 2, who('小雨'), EMPTY, p), 2)
  // 中间隔着别的卡片就不越过去；第一句在“如果”里时放到“如果”前面
  assert.equal(earlier(rows('栞,[bgm,旁白,'), 3, who('栞'), EMPTY, p), 3)
  assert.equal(earlier(rows('[bgm,[if,栞,[endif,'), 4, bg, EMPTY, p), 1)
  // 退场、已经在场的不动
  assert.equal(earlier(rows('栞,'), 1, { name: '栞', attrs: [{ name: '退场', value: null }] }, EMPTY, p), 1)
})

test('第二个人上场不会叠在第一个人身上', () => {
  const p = story()
  const [a, b] = p.characters
  const on = (...x: [typeof a, string][]) => ({ ...EMPTY, actors: x.map(([c, position]) => ({ id: c.id, name: c.name, face: '平静', position, distance: '平常距离' })) })
  assert.equal(entrance(EMPTY, a), '[栞 平静 居中]')
  assert.equal(entrance(on([a, '居中']), b), '[小雨 平静 靠右][栞 靠左]')
  assert.equal(entrance(on([a, '靠右']), b), '[小雨 平静 靠左]')
  assert.equal(entrance(on([a, '居中']), a), '[栞 平静]')
  assert.equal(freeSpot(on([a, '靠左'], [b, '靠右']), 'c99'), '居中')
})

test('一张卡片演之前的画面不算它自己', () => {
  const p = story()
  const d = docsOf('*a|一\n[栞 平静 居中]\n甲。\n')
  assert.deepEqual([stageBefore(p, d, at, 0).actors.length, stageAt(p, d, at, 0).actors.length], [0, 1])
})
