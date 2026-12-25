// 调试用：node spike/repl.ts start  启动常驻引擎；node spike/repl.ts "return 1;"  执行一段 TJS
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Engine } from './engine.ts'
const work = resolve(import.meta.dirname, '.work')
const dir = join(work, '测试 作品')
if (process.argv[2] === 'start') {
  const e = new Engine(join(dir, 'krkrz.exe'), join(dir, 'data'), join(work, '常驻'), { visible: true })
  while (e.alive) await new Promise((r) => setTimeout(r, 500))
} else {
  const chan = join(work, '常驻/repl')
  const out = join(chan, 'result.txt')
  rmSync(out, { force: true })
  rmSync(join(chan, 'resp'), { force: true })
  writeFileSync(join(chan, 'cmd.tmp'), `(function(r) { var a = [(string)r]; a.save('${out.replaceAll('\\', '/')}'); return 0; })((function() {\n${process.argv[2]}\n})())`)
  renameSync(join(chan, 'cmd.tmp'), join(chan, 'cmd'))
  for (let i = 0; i < 250 && !existsSync(join(chan, 'resp')); i++) await new Promise((r) => setTimeout(r, 20))
  await new Promise((r) => setTimeout(r, 30))
  const resp = existsSync(join(chan, 'resp')) ? readFileSync(join(chan, 'resp'), 'utf8') : '没有回应'
  console.log(existsSync(out) ? readFileSync(out).subarray(2).toString('utf16le').trim() : resp)
}
