// 下载引擎文件到 vendor/，核对校验值再解压。已经有的不会重复下载。用法：npm run vendor
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const vendor = resolve(import.meta.dirname, '../vendor')
const from = 'https://github.com/krkren/kagex/releases/download/0.28.1'
const FILES = [
  { name: 'engine', file: 'kagex_engine_windows.zip', sha: '07f43e956977e947590ba102530bf5e148eb5db7829b2c4501aa006c3a9e8782' },
  { name: 'release-tool', file: 'kagex-release-windows.zip', sha: '2a135cc5293ed17b62fd43ec097d6875cf6852ea5040e4b2b14e27dd5fb5605c' },
  { name: 'sample', file: 'kagex_sdl3_windows_release.zip', sha: 'b39bc68c573e5ab08a139cc5309baadf0daa43aa7af1a5e044a61e2485a071c8' },
]
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

mkdirSync(join(vendor, 'dl'), { recursive: true })
await Promise.all(
  FILES.map(async (f) => {
    const zip = join(vendor, 'dl', `${f.name}.zip`)
    if (!existsSync(zip) || sha(readFileSync(zip)) !== f.sha) {
      console.log('下载', `${from}/${f.file}`)
      const r = await fetch(`${from}/${f.file}`)
      if (!r.ok) throw new Error(`下载失败（${r.status}）：${f.file}`)
      const body = new Uint8Array(await r.arrayBuffer())
      if (sha(body) !== f.sha) throw new Error(`校验值对不上，没有保存：${f.file}`)
      writeFileSync(zip, body)
    }
    const to = join(vendor, f.name)
    if (existsSync(to)) return
    // 先解到临时名字，中途断了下次会重来
    const box = `${to}.tmp`
    rmSync(box, { recursive: true, force: true })
    mkdirSync(box)
    execFileSync('C:/Windows/System32/tar.exe', ['-xf', zip, '-C', box])
    renameSync(box, to)
    console.log('解压好了', f.name)
  }),
)
