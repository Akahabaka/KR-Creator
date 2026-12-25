// 生成软件自己的图标 resources/icon.png 和安装包用的 icon.ico。
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { drawSvg, place, writePng } from '../src/main/imaging.ts'
const res = resolve(import.meta.dirname, '../resources')
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect x="58" y="58" width="430" height="430" rx="96" fill="#010062"/><rect x="24" y="24" width="430" height="430" rx="96" fill="#5025ff"/>
<path d="M118 138h242a28 28 0 0 1 28 28v128a28 28 0 0 1-28 28H226l-62 56v-56h-46a28 28 0 0 1-28-28V166a28 28 0 0 1 28-28z" fill="#fff"/><path d="M206 180v100l86-50z" fill="#5025ff"/></svg>`
const big = drawSvg(svg)
writeFileSync(join(res, 'icon.png'), writePng(big))
const sizes = [16, 24, 32, 48, 64, 128, 256].map((n) => ({ n, png: writePng(place(big, n, n, 0, 0, n, n)) }))
const head = Buffer.alloc(6 + sizes.length * 16)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(sizes.length, 4)
let at = head.length
sizes.forEach(({ n, png }, i) => {
  const o = 6 + i * 16
  head.writeUInt8(n % 256, o)
  head.writeUInt8(n % 256, o + 1)
  head.writeUInt16LE(1, o + 4)
  head.writeUInt16LE(32, o + 6)
  head.writeUInt32LE(png.length, o + 8)
  head.writeUInt32LE(at, o + 12)
  at += png.length
})
writeFileSync(join(res, 'icon.ico'), Buffer.concat([head, ...sizes.map((s) => s.png)]))
