import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { attr, decode, encode, formatTag, makeChoice, makeLine, makeTags, parseBlocks, parseKs, partsText, plainText, printBlocks, printKs, readTag, updateLine, withAttr, type Block } from '../src/core/ks.ts'
import { buildEdges, unreachable } from '../src/core/graph.ts'
import { runnable } from '../src/core/stage.ts'

const vendor = resolve(import.meta.dirname, '../vendor/sample')
const samples = existsSync(vendor) ? globSync('**/*.ks', { cwd: vendor }).sort() : []

test('示例剧本写回后逐字节一致', { skip: !samples.length }, () => {
  for (const f of samples) {
    const buf = readFileSync(join(vendor, f))
    const src = decode(buf)!
    assert.ok(src, f)
    assert.deepEqual(Buffer.from(encode(printKs(parseKs(src.text)), src.encoding)), buf, f)
  }
})

test('逐句改写只影响那一句', { skip: !samples.length }, () => {
  let n = 0
  for (const f of samples) {
    const { text } = decode(readFileSync(join(vendor, f)))!
    const doc = parseKs(text)
    for (const s of doc.scenes)
      s.blocks.forEach((b, i) => {
        if (b.type !== 'line') return
        n++
        const parts = [{ text: '改过的 [台词]。' }]
        const nb = updateLine(b, b.speaker, b.display, parts, doc.eol)
        const out = printKs({ ...doc, scenes: doc.scenes.map((x) => (x === s ? { ...x, blocks: x.blocks.with(i, nb) } : x)) })
        const at = text.indexOf(b.raw)
        assert.ok(at >= 0)
        const again = parseKs(out).scenes[doc.scenes.indexOf(s)].blocks
        assert.equal(again.length, s.blocks.length, f)
        const t = again[i] as Extract<Block, { type: 'line' }>
        assert.equal(partsText(t.parts), '改过的 [台词]。')
        assert.equal(t.speaker, b.speaker)
        assert.equal(printBlocks(again.toSpliced(i, 1), '', doc.eol), printBlocks(s.blocks.toSpliced(i, 1), '', doc.eol))
      })
  }
  assert.ok(n > 500, `只测了 ${n} 句`)
})

test('没改动的台词沿用原文', () => {
  const src = '\t【小雪/？？？】你好[r]再见。\r\n'
  const { blocks } = parseBlocks(src)
  const b = blocks[0] as Extract<Block, { type: 'line' }>
  assert.equal(updateLine(b, '小雪', '？？？', b.parts, '\r\n'), b)
  assert.equal(updateLine(b, '小雪', null, b.parts, '\r\n').raw, '\t【小雪】你好[r]再见。\r\n')
})

test('标签属性的写法能还原', () => {
  for (const s of ['[小雪 微笑 居中]', '[eval exp="f.小雪好感 += 1"]', "[eval exp=\"f['a'] = 1\"]", '[seladd text="一起 走" target=*s_1]', '[position frame="&title()"]']) {
    assert.equal(formatTag(readTag(s, 1, ']')!.tag), s)
  }
  const tricky = { name: 'x', attrs: [{ name: 'a', value: `他说"it's]好" \`` }] }
  assert.deepEqual(readTag(formatTag(tricky), 1, ']')!.tag, tricky)
  const t = readTag('[小雪 微笑 居中]', 1, ']')!.tag
  assert.equal(formatTag(withAttr(withAttr(t, '微笑', undefined), 'time', '500')), '[小雪 居中 time=500]')
})

test('行首特殊符号和方括号不会变成指令', () => {
  for (const s of ['*笑*', ';注意', '@某人', '[旁白]']) {
    const b = makeLine(null, null, [{ text: s }], '\n')
    const again = parseBlocks(b.raw).blocks
    assert.equal(again.length, 1)
    assert.equal(again[0].type, 'line', s)
  }
})

const STORY = `; 开头
*s_1|放学后
[教室 黄昏]
【小雪】一起走吗？

[seladd text="好" target=*s_2]

[seladd text="不了" target=*s_3]
[select]
*s_2|回家
走吧。
[jump target=*s_4]

*s_3|天台
*点
[jump target=*点 cond="f.x"]
[if exp="f.x"]
[jump target=*s_9]
[endif]
*s_4|结局
[jump storage=ch2.ks]
*s_5|多余的
`

test('第二个【】、开头的 & 和 % 不会被引擎读错；没有话的台词不交给引擎', () => {
  assert.equal(makeLine('栞', null, [{ text: '【小声】别过来' }], '\n').raw, '【栞】〖小声〗别过来\n')
  assert.equal(plainText('&你好') + plainText('%五十') + plainText('A&B'), '＆你好％五十A&B')
  const t = readTag('[seladd text="`&你好" exp=&f.甲]', 1, ']')!.tag
  assert.equal(formatTag(t), '[seladd text="＆你好" exp="&f.甲"]')
  const d = parseKs('*a|一\n[initscene]\n【栞】\n旁白。\n[结束作品]\n')
  assert.equal(printKs(runnable(d, true)), '*a|一\n[initscene]\n旁白。\n[结束作品]\n')
})

test('选项合并、场景切分与连线', () => {
  const doc = parseKs(STORY)
  assert.equal(printKs(doc), STORY)
  assert.deepEqual(doc.scenes.map((s) => s.title), ['放学后', '回家', '天台', '结局', '多余的'])
  const choice = doc.scenes[0].blocks[2] as Extract<Block, { type: 'choice' }>
  assert.equal(choice.type, 'choice')
  assert.equal(choice.items.length, 2)
  assert.equal(attr(choice.items[1].tag, 'text'), '不了')
  // 只改第一个选项，第二个连同前面的空行不变
  const edited = makeChoice([{ tag: withAttr(choice.items[0].tag, 'text', '好啊'), raw: null }, choice.items[1]], '\n', choice.lead, choice.end)
  assert.equal(edited.raw, '[seladd text="好啊" target=*s_2]\n\n[seladd text="不了" target=*s_3]\n[select]\n')

  const files = new Map([['ch1.ks', doc], ['ch2.ks', parseKs('*a|第二章\n完。\n')]])
  const e = buildEdges(files).map((x) => `${x.from.scene}-${x.kind}->${x.to?.scene ?? '?' + x.target}`)
  assert.deepEqual(e, ['*s_1-choice->*s_2', '*s_1-choice->*s_3', '*s_2-jump->*s_4', '*s_3-jump->?*s_9', '*s_3-next->*s_4', '*s_4-jump->*a'])
  assert.deepEqual(unreachable(files, { file: 'ch1.ks', scene: '*s_1' }), [{ file: 'ch1.ks', scene: '*s_5' }])
})

test('缺少换行的文件末尾可以接着写', () => {
  const { blocks, tail } = parseBlocks('最后一句')
  assert.equal(printBlocks([...blocks, makeTags([{ name: 's', attrs: [] }], '\n')], tail, '\n'), '最后一句\n[s]\n')
})
