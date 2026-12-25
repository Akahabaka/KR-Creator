// 在整部作品里查找、替换。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Docs } from '../src/core/edit.ts'
import { findAll, hitAfter, matchesIn, replaceHits, sameHit } from '../src/core/find.ts'
import { parseKs, printKs } from '../src/core/ks.ts'
import { newProject } from '../src/core/project.ts'

const project = { ...newProject('查找'), chapters: [{ file: 'ch1.ks', title: '一' }, { file: 'ch2.ks', title: '二' }] }
const one = '*s1|放学\r\n[initscene]\r\n【栞】天台的风，天台的光。\r\n去[大字]天[正常字]台吧。\r\n\r\n天台\r\n[seladd text="去天台" target=*s2]\r\n[seladd text="回家"]\r\n[select]\r\n'
const two = '*s2|天台\r\n; 天台的注释\r\n[天台 黄昏]\r\nABC abc\r\n【栞/天台】到天台了。\r\n[结束作品]\r\n'
const docs: Docs = new Map([['ch1.ks', parseKs(one)], ['ch2.ks', parseKs(two)]])
const text = (d: Docs) => [...d.values()].map(printKs).join('')

test('只找台词和选项的文字，按故事的先后排', () => {
  const hits = findAll(docs, project, '天台')
  assert.deepEqual(hits.map((h) => [h.scene, h.item, h.from]), [['*s1', -1, 0], ['*s1', -1, 5], ['*s1', -1, 1], ['*s1', -1, 0], ['*s1', 0, 1], ['*s2', -1, 1]])
  assert.equal(findAll(docs, project, '').length, 0)
  assert.equal(findAll(docs, project, 'abc').length, 2, '不分大小写')
  assert.deepEqual(matchesIn('啊啊啊', '啊啊'), [[0, 2]])
})

test('从光标往后找，到底回到开头', () => {
  const hits = findAll(docs, project, '天台')
  assert.equal(hitAfter(docs, project, hits, { file: 'ch1.ks', scene: '*s1', block: 0 }), hits[0])
  assert.equal(hitAfter(docs, project, hits, { ...hits[0], from: hits[0].to }), hits[1])
  assert.equal(hitAfter(docs, project, hits, { ...hits[5], from: hits[5].to }), hits[0])
  assert.ok(sameHit(hits[2], { ...hits[2] }) && !sameHit(hits[0], hits[1]) && !sameHit(null, null))
})

test('全部替换：效果标签、说话人、注释和编号都不动', () => {
  const out = text(replaceHits(docs, findAll(docs, project, '天台'), '屋顶[上]'))
  assert.equal(
    out,
    one.replace('天台的风，天台的光', '屋顶[[上]的风，屋顶[[上]的光').replace('天[正常字]台', '屋顶[[上][正常字]').replace('\r\n天台\r\n', '\r\n屋顶[[上]\r\n').replace('text="去天台"', 'text="去屋顶[上]"') +
      two.replace('到天台了', '到屋顶[[上]了'),
  )
})

test('只换一处，别的原文一字不差', () => {
  const hits = findAll(docs, project, '天台')
  assert.equal(text(replaceHits(docs, [hits[1]], '楼顶')), one.replace('天台的光', '楼顶的光') + two)
})

test('整句删空就不留空台词，再读一遍还是同样的内容', () => {
  const next = replaceHits(docs, findAll(docs, project, '天台'), '')
  assert.equal(text(next), text(new Map([...next].map(([f, d]) => [f, parseKs(printKs(d))]))))
  const lines = next.get('ch1.ks')!.scenes[0].blocks.filter((b) => b.type === 'line')
  assert.equal(lines.length, 2)
})

test('到底时可以不绕回开头', () => {
  const hits = findAll(docs, project, '天台')
  assert.equal(hitAfter(docs, project, hits, { ...hits[5], from: hits[5].to }, false), null)
  assert.equal(hitAfter(docs, project, hits, { ...hits[0], from: hits[0].to }, false), hits[1])
})

test('旁白换成【……】开头，重开后还是旁白；行首的缩进留着', () => {
  const d: Docs = new Map([['ch1.ks', parseKs('*s1|一\r\n「你好」有人说。\r\n\t「你好」\r\n')], ['ch2.ks', parseKs('')]])
  let out = replaceHits(d, findAll(d, project, '「'), '【')
  out = replaceHits(out, findAll(out, project, '」'), '】')
  const back = parseKs(text(out)).scenes[0].blocks
  assert.deepEqual(back.map((b) => b.type === 'line' && b.speaker), [null, null])
  assert.equal(text(out), '*s1|一\r\n〖你好〗有人说。\r\n\t〖你好〗\r\n')
})
