// 盯着软件、引擎、导出工具和导出的游戏有没有连外面。用法：node spike/watch-net.ts 秒数
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = async (cmd: string, args: string[]) => (await promisify(execFile)(`C:/Windows/System32/${cmd}.exe`, args, { encoding: 'utf8', maxBuffer: 1 << 26, windowsHide: true })).stdout
const NAMES = /^(KR Creator|electron|krkrz|kagex-release|game|天台之约.*|kr-creator.*)\.exe$/i
const end = Date.now() + Number(process.argv[2] ?? 60) * 1000
const seen = new Set<string>()
const names = new Map<string, string>()
const out = new Set<string>()
let rounds = 0
const scanNames = async () => {
  while (Date.now() < end) {
    for (const m of (await run('tasklist', ['/fo', 'csv', '/nh'])).matchAll(/^"([^"]+)","(\d+)"/gm)) if (NAMES.test(m[1])) { names.set(m[2], m[1]); seen.add(m[1]) }
    await new Promise((r) => setTimeout(r, 200))
  }
}
const all = new Map<string, Set<string>>()
const scanNet = async () => {
  while (Date.now() < end) {
    for (const m of (await run('netstat', ['-ano'])).matchAll(/^\s*TCP\s+\S+\s+(\S+)\s+\S+\s+(\d+)\s*$/gm)) {
      if (/^(127\.|\[::1\]|0\.0\.0\.0|\[::\])/.test(m[1])) continue
      if (!all.has(m[2])) all.set(m[2], new Set())
      all.get(m[2])!.add(m[1])
    }
    rounds++
    await new Promise((r) => setTimeout(r, 120))
  }
}
await Promise.all([scanNames(), scanNet()])
for (const [pid, name] of names) for (const to of all.get(pid) ?? []) out.add(`${name} → ${to}`)
console.log(`看了 ${rounds} 次；见到的程序：${[...seen].join('、')}；同时别的程序有 ${[...all].filter(([pid]) => !names.has(pid)).length} 个连着外面（说明监视有效）`)
console.log(out.size ? `连了外面：\n${[...out].join('\n')}` : '没有任何对外连接')
