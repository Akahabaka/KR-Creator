import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseKs, printBlocks } from '../src/core/ks.ts'
import { blockAt, forceReach, previewText, textIndex } from '../src/core/flow.ts'
import { CH1, CH2 } from './story.ts'

test('台词编号和引擎一致', () => {
  // 引擎 0.28.1 对这段的编号见 spike/texts.ts
  const s = parseKs(`*s_t|测试
[initscene]
【小雪】一个普通句子。
【小雪】A1[大字]A2[正常字]A3
【小雪】[抖字]B1[正常字]
C1[r]C2[ruby text="hàn"]汉C3
D1[l]D2
【小雪】[停顿]E1[停顿 time=100]E2[停顿]
`).scenes[0]
  const lines = s.blocks.map((b, i) => (b.type === 'line' ? textIndex(s, i) : 0)).filter(Boolean)
  assert.deepEqual(lines, [1, 2, 5, 6, 7, 8])
  assert.equal(blockAt(s, 3), blockAt(s, 2))
  assert.equal(blockAt(s, 9), s.blocks.length - 1)
})

test('条件改成走得到目标', () => {
  const doc = parseKs(CH2)
  const s = doc.scenes[0]
  const text = (t: number) => printBlocks(forceReach(s.blocks, t, '\n'), '', '\n')
  const inIf = s.blocks.findIndex((b) => b.raw.includes('早上好'))
  const inElse = s.blocks.findIndex((b) => b.raw.includes('……早。'))
  const after = s.blocks.findIndex((b) => b.raw.includes('坏结局'))
  assert.match(text(inIf), /\[if exp=true\]/)
  assert.match(text(inElse), /\[if exp=false\]/)
  assert.match(text(after), /\[if exp=false\]/)
  assert.equal(text(2), printBlocks(s.blocks, '', '\n'))
  // 走到好结局要让“好感 ≥ 3”成立
  assert.match(previewText('ch2.ks', doc, '*s_eeee', 1), /\[if exp=true\]/)
})

test('只能从别的章节进来的场景也能预览', () => {
  const doc = parseKs('*a|一\n[initscene]\n甲\n[jump storage=x.ks]\n*b|二\n乙\n')
  assert.match(previewText('ch1.ks', doc, '*b', 0), /\[initscene\]\n\[jump target=\*b\]\n甲/)
  const plain = parseKs(CH1)
  assert.equal(previewText('ch1.ks', plain, '*s_cccc', 1), CH1)
})
