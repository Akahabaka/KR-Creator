// 把要放到发布页的文件收进 dist/发布 <版本>/：安装程序、免安装版、发布说明、校验值。先跑 npm run dist。源码包由 GitHub 自动生成。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
if (git('status', '--porcelain')) throw new Error('还有没提交的改动，发布页上的源码会和安装包对不上')

const out = join(root, `dist/发布 ${version}`)
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const names = [`KR-Creator-${version}-setup.exe`, `KR-Creator-${version}-portable.zip`]
for (const n of names) {
  if (!existsSync(join(root, 'dist', n))) throw new Error(`缺少 dist/${n}，先运行 npm run dist`)
  copyFileSync(join(root, 'dist', n), join(out, n))
}
// 占位背景和立绘不能分发，见 template-src/art/README.md
if (/resources[\\/]art[\\/]/.test(execFileSync('C:/Windows/System32/tar.exe', ['-tf', join(out, names[1])], { encoding: 'utf8', maxBuffer: 1e8 }))) throw new Error('安装包里带了占位背景或立绘，不能发布')
copyFileSync(join(root, `docs/发布说明-${version}.md`), join(out, '发布说明.md'))
writeFileSync(join(out, 'SHA256.txt'), names.map((n) => `${createHash('sha256').update(readFileSync(join(out, n))).digest('hex')}  ${n}\r\n`).join(''))
console.log(readFileSync(join(out, 'SHA256.txt'), 'utf8') + out)
