// 用法：node spike/test-roundtrip.ts <含 .ks 的目录>
// 验证：1) 解析再写回逐字节一致；2) 改一句只变那一句；3) 列出落入“代码卡片”的内容。
import { readFileSync, globSync } from 'node:fs'
import { join } from 'node:path'
import { decode, encode, parse, print, setLineText } from './ks-core.ts'

const root = process.argv[2]
const files = globSync('**/*.ks', { cwd: root }).sort()
if (!files.length) throw new Error(`没有找到 .ks：${root}`)

let failed = 0
let edits = 0
const kinds: Record<string, number> = {}
const unknown: string[] = []
const fail = (f: string, why: string) => {
  failed++
  console.log(`失败 ${f}：${why}`)
}

for (const f of files) {
  const buf = readFileSync(join(root, f))
  const src = decode(buf)
  if (!src) {
    fail(f, '编码无法逐字节还原')
    continue
  }
  const segs = parse(src.text)
  for (const s of segs) {
    kinds[s.kind] = (kinds[s.kind] ?? 0) + 1
    if (s.kind === 'code' && s.reason === '语法未识别') unknown.push(`${f}: ${s.raw.trim().slice(0, 100)}`)
  }
  if (Buffer.compare(encode(print(segs), src.encoding), buf) !== 0) fail(f, '写回后不一致')

  // 逐句改写每一条台词，确认前后内容原封不动
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    if (s.kind !== 'line') continue
    edits++
    const changed = setLineText(s, '改过的台词。')
    const before = print(segs.slice(0, i))
    const after = print(segs.slice(i + 1))
    const text = before + changed.raw + after
    const again = parse(text)
    const t = again[i]
    if (again.length !== segs.length || t.kind !== 'line' || t.text !== '改过的台词。' || t.speaker !== s.speaker)
      fail(f, `第 ${i} 段改写后结构变了：${s.raw.trim().slice(0, 60)}`)
  }
}

console.log(`文件 ${files.length}，逐句改写 ${edits} 次，失败 ${failed}`)
console.log('段落类型', kinds)
console.log(`未识别 ${unknown.length} 处`)
for (const u of unknown.slice(0, 40)) console.log('  ' + u)
process.exit(failed ? 1 : 0)
