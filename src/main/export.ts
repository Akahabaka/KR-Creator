// 导出。游戏：调用随软件附带的 kagex-release，再把结果整理成中文名字的文件夹和压缩包。源码：能在 IDE 里改、运行和打包的整个工程。
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { join } from 'node:path'
import type { ExportResult } from '../core/api.ts'
import { DEBUG_MENU, ideFiles } from '../core/ide.ts'
import { encode, parseKs, printKs } from '../core/ks.ts'
import { folderName } from '../core/names.ts'
import { originalsOf, type Project } from '../core/project.ts'
import { runnable } from '../core/stage.ts'
import { withoutMeta } from './imaging.ts'
import { inside, listSounds, MARK, readChapter } from './project.ts'
import { zipFolder } from './zip.ts'

export interface ExportTools {
  /** kagex-release.exe */
  tool: string
  /** 放引擎包的目录 */
  engines: string
  cache: string
  /** 要附进游戏的许可说明 */
  notices: string
}

/** 源码工程里还要放引擎。 */
export interface SourceTools extends Omit<ExportTools, 'cache'> {
  engine: string
}

const fileName = (s: string) => folderName(s) || '游戏'

const versionOf = (p: Project) => (/^\d+(\.\d+){0,3}$/.test(p.version) ? p.version : '0.1.0')

/** 把作品的数据复制到 to/data，补齐剧本的头尾，写上版本号。原件不动。 */
async function copyData(dir: string, p: Project, to: string) {
  await cp(join(dir, 'data'), join(to, 'data'), { recursive: true, filter: (f) => !/\.scn(\.json)?$|\.tmp~$/.test(f) })
  // 剧本缺头少尾时补上，和预览里看到的一致
  p.chapters.forEach((c, i) => {
    const got = readChapter(dir, c.file)
    if (got.readonly) return
    const text = printKs(runnable(parseKs(got.text), i === 0))
    if (text !== got.text) writeFileSync(join(to, 'data/scenario', c.file), encode(text, got.encoding))
  })
  const first = join(to, 'data/main/first.ks')
  if (existsSync(first)) writeFileSync(first, readFileSync(first, 'utf8').replace(/(sf\.software_version\s*=\s*")[^"]*"/, (_, a: string) => `${a}${versionOf(p)}"`))
}

/** 打包工具的设定。icon 是图标相对这份设定的位置。 */
const releaseJson = (p: Project, icon: string) =>
  JSON.stringify(
    {
      format: 1,
      identity: { title: p.title, shortName: p.title.slice(0, 12), exeName: 'game', version: versionOf(p), copyright: p.author ? `(c) ${new Date().getFullYear()} ${p.author}` : '', orgName: 'KRCreator', appName: `g${p.saveId.replace(/[^\w]/g, '').slice(0, 12)}`, icon },
      contents: { framework: true, font: true, licenses: true, plugins: 'all', compileScripts: true },
      media: { audio: { convert: 'keep' } },
      scenes: { compile: true, encrypt: false },
      output: { folder: 'release', archive: 'none', checksums: false, check: true },
      platforms: { windows: { enabled: true, data: 'xp3', versionInfo: true } },
    },
    null,
    2,
  )

/** 导出源码工程，返回它的文件夹。已经导出过的那份可能正在被人改，从不覆盖，另起一个名字。 */
export async function exportSource(dir: string, p: Project, icon: string, tools: SourceTools, progress: (text: string) => void): Promise<string> {
  const target = join(dir, '导出')
  mkdirSync(target, { recursive: true })
  const name = `${fileName(p.title)} 源码`
  let folder = join(target, name)
  for (let n = 2; existsSync(folder); n++) folder = join(target, `${name} ${n}`)
  // 先用临时名字，中途失败不会留下看着完整的半份
  const work = join(dir, '.krc/export-source')
  rmSync(work, { recursive: true, force: true })
  mkdirSync(join(work, 'tools'), { recursive: true })
  progress('正在复制剧本和素材')
  await copyData(dir, p, work)
  const config = join(work, 'data/main/Config.tjs')
  writeFileSync(config, readFileSync(config, 'utf8').replace(...DEBUG_MENU))
  copyFileSync(join(dir, MARK), join(work, MARK))
  // 换掉、删掉的图不带走；带走的也去掉拍摄地点之类
  mkdirSync(join(work, 'originals'))
  for (const f of originalsOf(p)) {
    const from = inside(dir, 'originals', f)
    if (existsSync(from)) writeFileSync(join(work, 'originals', f), withoutMeta(readFileSync(from)))
  }
  if (existsSync(join(dir, '.krc/layout.json'))) {
    mkdirSync(join(work, '.krc'))
    copyFileSync(join(dir, '.krc/layout.json'), join(work, '.krc/layout.json'))
  }
  progress('正在放入引擎和打包工具')
  await cp(tools.engine, join(work, 'engine'), { recursive: true })
  await cp(tools.engines, join(work, 'tools/engines'), { recursive: true })
  copyFileSync(tools.tool, join(work, 'tools/kagex-release.exe'))
  copyFileSync(icon, join(work, 'tools/icon.png'))
  if (existsSync(tools.notices)) await cp(tools.notices, join(work, 'licenses'), { recursive: true })
  writeFileSync(join(work, 'release.json'), releaseJson(p, 'tools/icon.png'))
  for (const [f, text] of Object.entries(ideFiles({ project: p, sounds: listSounds(dir), scenes: [], file: '' }))) {
    mkdirSync(join(work, f, '..'), { recursive: true })
    writeFileSync(join(work, f), text)
  }
  renameSync(work, folder)
  return folder
}

export async function exportGame(dir: string, p: Project, icon: string, tools: ExportTools, progress: (text: string) => void): Promise<ExportResult> {
  // 在临时目录里打包，作品文件夹保持干净；数据用复制的，打包工具不会碰到原件
  const work = join(dir, '.krc/export')
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  progress('正在复制素材')
  await copyData(dir, p, work)
  copyFileSync(icon, join(work, 'icon.png'))
  writeFileSync(join(work, 'release.json'), releaseJson(p, 'icon.png'))
  progress('正在编译剧本、打包图片（大约半分钟）')
  const out = await run(tools, join(work, 'release.json'))
  const made = out.outputs?.find((o) => o.platform === 'windows')
  if (!out.ok || !made?.folder) throw new Error(out.error || '打包工具没有成功，但没说原因')
  if (out.check?.ran && !out.check.ok) throw new Error(`打包好的游戏启动时报错：${out.check.errors?.[0] ?? out.check.message}`)

  progress('正在整理文件')
  const title = fileName(p.title)
  const name = `${title} ${versionOf(p)}`
  const target = join(dir, '导出')
  mkdirSync(target, { recursive: true })
  const fresh = made.folder
  renameSync(join(fresh, 'game.exe'), join(fresh, `${title}.exe`))
  if (existsSync(join(fresh, 'game.cf'))) renameSync(join(fresh, 'game.cf'), join(fresh, `${title}.cf`))
  if (existsSync(tools.notices)) for (const f of readdirSync(tools.notices)) copyFileSync(join(tools.notices, f), join(fresh, 'licenses', f))
  const packed = zipFolder(fresh, name, join(work, 'game.zip'))
  // 都备好了才换掉上次导出的。试玩的存档搬到新的里
  const folder = join(target, name)
  const zip = join(target, `${name}.zip`)
  if (existsSync(folder)) {
    const old = join(work, 'old')
    try {
      renameSync(folder, old)
    } catch {
      throw new Error(`上次导出的“${name}”正开着，先关掉那个游戏和文件夹窗口，再导出一次`)
    }
    if (existsSync(join(old, 'savedata'))) renameSync(join(old, 'savedata'), join(fresh, 'savedata'))
  }
  renameSync(fresh, folder)
  rmSync(zip, { force: true })
  if (packed) renameSync(join(work, 'game.zip'), zip)
  rmSync(work, { recursive: true, force: true })
  return { checked: !!out.check?.ran, folder, zip: packed ? zip : '', bytes: packed ? statSync(zip).size : 0 }
}

interface ToolOutput {
  ok: boolean
  error?: string
  outputs?: { platform: string; folder: string }[]
  check?: { ran: boolean; ok: boolean; message: string; errors?: string[] }
}

function run(tools: ExportTools, release: string): Promise<ToolOutput> {
  return new Promise((done, fail) => {
    const args = ['--cli', 'build', release, '--platform=windows', `--engines=${tools.engines}`, '--json']
    const proc = spawn(tools.tool, args, { env: { ...process.env, KAGEX_RELEASE_CACHE: tools.cache, SDL_AUDIO_DRIVER: 'dummy' }, windowsHide: true })
    let text = ''
    let err = ''
    proc.stdout.setEncoding('utf8').on('data', (s) => (text += s))
    proc.stderr.setEncoding('utf8').on('data', (s) => (err += s))
    proc.on('error', (e) => fail(new Error(`打包工具没能启动：${e.message}`)))
    proc.on('close', () => {
      try {
        done(JSON.parse(text.slice(text.indexOf('{'))))
      } catch {
        fail(new Error(`打包工具的回应看不懂：${(text + err).slice(-400)}`))
      }
    })
  })
}
