// 汇总许可说明：resources/notices（附进导出的游戏）和 resources/THIRD-PARTY.txt（软件自己用到的开源组件）。
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const res = join(root, 'resources')
const notices = join(res, 'notices')
rmSync(notices, { recursive: true, force: true })
mkdirSync(notices, { recursive: true })

const ofl = readFileSync(join(root, 'vendor/sample/data/others/notosanscjk-OFL.txt'), 'utf8').replace(/^\ufeff/, '')
writeFileSync(join(notices, 'noto-sans-sc.txt'), `Noto Sans SC (Medium, Black)\nCopyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'\n\n${ofl}`)
writeFileSync(
  join(notices, 'kagex.txt'),
  `KAGEX 与示例素材
Limited Partnership Wamsoft / krkren (https://github.com/krkren/kagex)

游戏的脚本框架、部分界面图和界面音效，来自 KAGEX 自带的示例。
示例里的立绘、背景、CG 和音乐没有随 KR Creator 分发。
KAGEX 的许可与吉里吉里2、KAG3 完全相同（The license for KAGEX is exactly the same as that of Kirikiri 2 and KAG3.），
原文见同一文件夹里的 kirikiri2-kag3.txt（取自 https://github.com/krkrz/krkr2）。
吉里吉里Z 引擎的许可见引擎旁边的 license.txt。
`,
)
copyFileSync(join(root, 'template-src/notices/kirikiri2-kag3.txt'), join(notices, 'kirikiri2-kag3.txt'))

// 只在开发时用、不会进到软件里的不列
const TOOLS = /^(@types\/|@vitejs\/|electron(-|$)|vite$|typescript$|playwright-core$)/
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: object; devDependencies: object }
const seen = new Map<string, string>()
/** 包里没附许可原文，但和另一个包出自同一个仓库、同一份许可。 */
const SAME: Record<string, string> = { 'react-compiler-runtime': 'react' }
/** package.json 里的仓库地址五花八门，统一成能点开的网址。 */
const home = (r?: string | { url?: string }) => (typeof r === 'string' ? r : (r?.url ?? '')).replace(/^git\+/, '').replace(/^(ssh:\/\/)?git@github\.com[:/]/, 'https://github.com/').replace(/^git:/, 'https:').replace(/^(github:)?([\w.-]+\/[\w.-]+)$/, 'https://github.com/$2').replace(/\.git$/, '')
const walk = (name: string, from: string) => {
  let dir = ''
  for (let d = from; !dir; d = resolve(d, '..')) {
    if (existsSync(join(d, 'node_modules', name, 'package.json'))) dir = join(d, 'node_modules', name)
    else if (d === resolve(d, '..')) return
  }
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { version: string; license?: string; author?: string | { name: string }; repository?: string | { url?: string }; dependencies?: object }
  const id = `${name} ${p.version}`
  if (seen.has(id)) return
  const own = SAME[name] ? join(root, 'node_modules', SAME[name]) : dir
  const file = readdirSync(own).find((f) => /^(licen[sc]e|copying)/i.test(f))
  const url = home(p.repository)
  const who = typeof p.author === 'string' ? p.author : (p.author?.name ?? '')
  seen.set(id, `${id}（${p.license ?? '见下'}）${url ? `\n源码：${url}` : ''}\n\n${file ? readFileSync(join(own, file), 'utf8').trim() : `许可：${p.license}${who ? `，作者 ${who}` : ''}`}`)
  for (const d of Object.keys(p.dependencies ?? {})) walk(d, dir)
}
for (const n of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) if (!TOOLS.test(n)) walk(n, root)
const line = '\n\n' + '-'.repeat(72) + '\n\n'
writeFileSync(
  join(res, 'THIRD-PARTY.txt'),
  `KR Creator\n\n${readFileSync(join(root, 'LICENSE'), 'utf8').trim()}${line}用到的开源组件\n\n图片库 resvg-js 用 MPL-2.0，没有改动过，源码在下面列出的网址；它的本机部分由 Rust 的 resvg（https://github.com/linebender/resvg）等组件编译而成，所用组件见其源码里的 Cargo.toml。\n引擎 krkrz 的许可在 resources/engine/license.txt 和 resources/engine/licenses 里，KAGEX 的在 resources/notices 里。\nElectron 和 Chromium 的许可在 LICENSE.electron.txt 和 LICENSES.chromium.html 里。\n字体 Noto Sans SC 的许可在 resources/notices/noto-sans-sc.txt 里。${line}${[...seen.values()].sort().join(line)}\n`,
)
console.log(`${seen.size} 个组件`)
