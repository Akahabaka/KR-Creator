// 作品文件夹的读写。剧本 .ks 是正文的唯一依据；project.krc.json 存角色、素材和设置。
import { closeSync, copyFileSync, cpSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve, sep } from 'node:path'
import { roleHolder, sceneHolder } from '../core/art.ts'
import type { Opened, OpenedChapter, Sounds } from '../core/api.ts'
import { DEBUG_MENU } from '../core/ide.ts'
import { decode, encode, newSceneId, parseKs, type Encoding } from '../core/ks.ts'
import { CHAPTER, configTjs, envinit, eveningHolder, faceCode, firstChapterText, GENERATED, newProject, parseProject, settingsTjs, valuesKs, type Background, type Character, type Face, type Project } from '../core/project.ts'
import { bounds, cover, drawSvg, place, readImage, writePng, type Bitmap } from './imaging.ts'
import { applyTheme, originalArt } from './theme.ts'

export const MARK = 'project.krc.json'
const BOM = '\ufeff'

/** 先写临时文件再改名，中途断电也不会留下半个文件。 */
export function writeSafe(file: string, content: string | Uint8Array) {
  mkdirSync(join(file, '..'), { recursive: true })
  const tmp = `${file}.tmp~`
  const fd = openSync(tmp, 'w')
  try {
    writeFileSync(fd, content)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  for (let left = 8; ; left--) {
    try {
      return renameSync(tmp, file)
    } catch (e) {
      // 杀毒软件或网盘可能正占着旧文件，等一下再试
      if (!left || !['EPERM', 'EBUSY', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
}

const FILE_ERRORS: Record<string, string> = {
  EPERM: '文件是只读的，或者正被别的程序占用',
  EACCES: '文件是只读的，或者正被别的程序占用',
  EBUSY: '文件正被别的程序占用',
  ENOSPC: '磁盘空间不够了',
  ENOENT: '找不到文件',
  EROFS: '这个磁盘不能写入',
}
/** 把读写文件的报错换成看得懂的话。 */
export function plainFileError(e: unknown): string {
  const { code, path, dest } = (e ?? {}) as { code?: string; path?: string; dest?: string }
  const why = FILE_ERRORS[code ?? '']
  if (why) return `${why}：${basename(dest ?? path ?? '')}`
  return e instanceof Error ? e.message : String(e)
}

const FOLDERS = ['main', 'image', 'sound', 'effect', 'scenario', 'bgimage', 'fgimage', 'evimage', 'bgm', 'voice', 'rule', 'thum', 'others']
/** 压缩包、网盘和安装程序都可能丢掉空文件夹，用之前补齐。 */
const addFolders = (dir: string) => {
  mkdirSync(join(dir, 'originals'), { recursive: true })
  for (const d of FOLDERS) mkdirSync(join(dir, 'data', d), { recursive: true })
}
const writeIfChanged = (file: string, content: string) => {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return false
  writeSafe(file, content)
  return true
}

/** 拼出作品内的路径，拒绝跑到文件夹外面。 */
export function inside(dir: string, ...parts: string[]): string {
  const base = resolve(dir)
  const full = resolve(base, ...parts)
  if (full !== base && !full.startsWith(base + sep)) throw new Error('路径超出了作品文件夹')
  return full
}

export function createProject(dir: string, title: string, template: string): Opened {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error(existsSync(join(dir, 'project.krc.json')) ? `已经有一部叫“${basename(dir)}”的作品了，换个名字吧。想接着写它，就从“最近的作品”打开` : `这里已经有一个叫“${basename(dir)}”的文件夹，换个名字吧`)
  cpSync(template, join(dir, 'data'), { recursive: true })
  addFolders(dir)
  const project = newProject(title)
  writeSafe(join(dir, 'data/scenario', project.chapters[0].file), BOM + firstChapterText(newSceneId([])))
  saveProject(dir, project)
  applyTheme(project, template, join(dir, 'data'))
  return openProject(dir)
}

export function openProject(dir: string): Opened {
  const notes: string[] = []
  const project = readSettings(dir, notes)
  addFolders(dir)
  restoreChapters(dir, project, notes)
  const added = newChapters(dir, project)
  project.chapters.push(...added.map((file) => ({ file, title: basename(file, '.ks') })))
  const files: Opened['files'] = {}
  for (const c of project.chapters) files[c.file] = readChapter(dir, c.file)
  let layout: Opened['layout'] = {}
  try {
    layout = JSON.parse(readFileSync(join(dir, '.krc/layout.json'), 'utf8'))
  } catch {
    // 排版信息丢了会自动重排
  }
  return { dir, project, files, layout, sounds: listSounds(dir), macros: customMacros(dir), added, notes, trusted: false, sample: false }
}

/** 备份文件夹，新的在前。 */
const backups = (dir: string) => {
  const root = join(dir, '.krc/backup')
  return existsSync(root) ? readdirSync(root).sort().reverse().map((d) => ({ at: join(root, d), day: d.replace(/^\d+-0?(\d+)-0?(\d+)-(\d+)-(\d+).*/, '$1 月 $2 日 $3:$4') })) : []
}

/** 读作品设定。坏了就用最近一份好的备份顶上，坏的那份留着。 */
function readSettings(dir: string, notes: string[]): Project {
  const mark = join(dir, MARK)
  const text = existsSync(mark) ? readFileSync(mark, 'utf8') : ''
  const good = parseProject(text)
  if (good) return good
  const format = Number(/"format"\s*:\s*(\d+)/.exec(text)?.[1] ?? 1)
  if (format > 1) throw new Error('这个作品是用更新版本的软件做的，请先升级软件')
  for (const b of backups(dir)) {
    const from = join(b.at, MARK)
    const p = existsSync(from) ? parseProject(readFileSync(from, 'utf8')) : null
    if (!p) continue
    if (existsSync(mark)) copyFileSync(mark, join(dir, '.krc', `坏掉的设定-${Date.now()}.json`))
    writeSafe(mark, readFileSync(from))
    notes.push(`作品设定坏了，已换成 ${b.day} 的备份。那以后加的角色、背景和数值要重新加一次，剧本没有动`)
    return p
  }
  throw new Error(existsSync(mark) ? `作品设定（${MARK}）坏了，也没有能用的备份，打不开` : `这个文件夹不是 KR Creator 的作品（缺少 ${MARK}）`)
}

/** 登记过的剧本不见了，或者断电后只剩一片空白：从备份里找回来，找不回的先不算进作品。 */
function restoreChapters(dir: string, p: Project, notes: string[]) {
  const blank = (f: string) => {
    const b = readFileSync(f)
    return b.length > 0 && b.every((x) => x === 0)
  }
  p.chapters = p.chapters.filter((c) => {
    const f = inside(dir, 'data/scenario', c.file)
    if (existsSync(f) && !blank(f)) return true
    const b = backups(dir).find((x) => existsSync(join(x.at, c.file)) && !blank(join(x.at, c.file)))
    if (b) writeSafe(f, readFileSync(join(b.at, c.file)))
    notes.push(b ? `“${c.title}”的剧本文件不见了，已用 ${b.day} 的备份补上` : `找不到“${c.title}”的剧本文件 ${c.file}，备份里也没有，先当作没有这一章。找到后放回 data/scenario，再打开作品就会收进来`)
    return !!b
  })
  if (!p.chapters.length) throw new Error('这部作品的剧本文件都不见了，备份里也没有。请看看文件夹是不是没有复制完整')
}

/** 作者在别的编辑器里加的章节：剧本文件夹里还没登记、又写了场景的文件。 */
const newChapters = (dir: string, p: Project) => {
  const from = join(dir, 'data/scenario')
  // 作者在 !scnlist.txt 里排过的照那个次序，别的按文件名
  const listed = existsSync(join(from, '!scnlist.txt')) ? readFileSync(join(from, '!scnlist.txt'), 'utf8').split(/\r?\n/).map((x) => x.trim()) : []
  const place = (f: string) => (listed.includes(f) ? listed.indexOf(f) : listed.length)
  return readdirSync(from)
    .filter((f) => CHAPTER.test(f) && !p.chapters.some((c) => c.file.toLowerCase() === f.toLowerCase()) && parseKs(readChapter(dir, f).text).scenes.length)
    .sort((a, b) => place(a) - place(b) || a.localeCompare(b, 'en', { numeric: true }))
}

export function readChapter(dir: string, file: string): OpenedChapter {
  const buf = readFileSync(inside(dir, 'data/scenario', file))
  const got = decode(buf)
  // 开头的 BOM 要去掉，不然第一场的标签认不出来
  return got ? { ...got, readonly: false } : { text: buf.toString('utf8').replace(/^\ufeff/, ''), encoding: 'utf8', readonly: true }
}

const customMacros = (dir: string): string[] => {
  const f = join(dir, 'data/scenario/custom_macro.ks')
  const text = existsSync(f) ? (decode(readFileSync(f))?.text ?? '') : ''
  return [...text.matchAll(/^[^;\r\n]*?[[@]macro\s+name=["']?([^\s"'\]]+)/gm)].map((m) => m[1])
}

const VERSION = 'main/krc_version.txt'
/** 形如 0.1.0-指纹。写在作品里，所以只认这个样子，免得拿去拼路径时出岔子。 */
const versionOf = (data: string) => (existsSync(join(data, VERSION)) ? /^(\d+\.\d+\.\d+-)?[0-9a-f]{16}$/.exec(readFileSync(join(data, VERSION), 'utf8').trim())?.[0] : undefined) ?? '旧版'
export const outdated = (dir: string, template: string) => versionOf(join(dir, 'data')) !== versionOf(template)
/** 用更新版的软件打开过，引擎文件比这边的新：旧软件不能拿自己的去盖。 */
export function refuseNewer(dir: string, template: string) {
  const [work, mine] = [join(dir, 'data'), template].map((d) => versionOf(d).split('-')[0].split('.').map(Number))
  if (work.length === 3 && mine.length === 3 && (work[0] - mine[0] || work[1] - mine[1] || work[2] - mine[2]) > 0) throw new Error(`这部作品用 KR Creator ${work.join('.')} 打开过，比现在这个版本新。请先升级软件`)
}

/** 用户自己写代码的地方，更新时不碰。 */
const CUSTOM = /(^|[\\/])custom(_world)?\.tjs$|(^|[\\/])custom_macro\.ks$/
/** 以前的模板有、现在不要了的文件：自绘的鼠标指针。 */
const RETIRED = ['main/cursors.csv', ...['default', 'pointed', 'click', 'text', 'drag'].map((n) => `image/cursor_${n}.png`)]
/** 逐个重画。原图丢了或坏了的先沿用现有的图，返回它们的名字。 */
const redraw = (list: { name: string; draw: () => void }[]): string[] =>
  list.flatMap(({ name, draw }) => {
    try {
      draw()
      return []
    } catch (e) {
      const { code } = e as NodeJS.ErrnoException
      if (code && code !== 'ENOENT') throw e
      return [name]
    }
  })
/** 软件升级后，把作品里的引擎文件换成新的。换掉的留一份在 .krc/replaced。返回缺了原图、没能重画的。 */
export function upgrade(dir: string, p: Project, template: string): string[] {
  const data = join(dir, 'data')
  const keep = join(dir, '.krc/replaced', versionOf(data))
  // 上次更新中途断过的话，作者改过的那份已经在里面了，不能再拿换到一半的去盖
  const once = { recursive: true, force: false }
  for (const d of ['main', 'system']) if (existsSync(join(data, d))) cpSync(join(data, d), join(keep, d), once)
  mkdirSync(join(keep, 'scenario'), { recursive: true })
  for (const f of readdirSync(join(template, 'scenario'))) if (existsSync(join(data, 'scenario', f))) cpSync(join(data, 'scenario', f), join(keep, 'scenario', f), once)
  // 界面图、音效这些可能被作者换过，和新的不一样就留底
  for (const f of readdirSync(template, { recursive: true }) as string[]) {
    const [mine, next] = [join(data, f), join(template, f)]
    if (/^(main|system|scenario)([\\/]|$)/.test(f) || !existsSync(mine) || statSync(next).isDirectory() || readFileSync(mine).equals(readFileSync(next))) continue
    cpSync(mine, join(keep, f), once)
  }
  for (const f of RETIRED) rmSync(join(data, f), { force: true })
  const config = join(data, 'main/Config.tjs')
  const debug = existsSync(config) && readFileSync(config, 'utf8').includes(DEBUG_MENU[1])
  cpSync(template, data, { recursive: true, filter: (from, to) => !(from.endsWith('krc_version.txt') || (CUSTOM.test(from) && existsSync(to))) })
  // 导出过源码的工程，“调试”菜单照旧能用
  if (debug) writeSafe(config, readFileSync(config, 'utf8').replace(...DEBUG_MENU))
  saveProject(dir, p)
  // 占位图可能换过；标题画面会用到背景和 CG，所以最后画
  const lost = redraw([
    ...p.characters.filter((c) => c.faces.some((f) => !f.original)).map((c) => ({ name: c.name, draw: () => renderCharacter(dir, p, c, template) })),
    ...p.backgrounds.filter((b) => !b.originals.day).map((b) => ({ name: b.name, draw: () => renderBackground(dir, p, b, template) })),
    ...p.pictures.filter((c) => !c.original).map((c) => ({ name: c.name, draw: () => renderPicture(dir, p, c.name, undefined, template) })),
  ])
  applyTheme(p, template, data)
  // 最后才记版本：中途断了，下次打开会重来
  writeSafe(join(data, VERSION), versionOf(template))
  return lost
}

const BACKUPS = 10
/** 每次打开作品时留一份剧本和设定的备份，只保留最近几份。 */
export function backup(dir: string) {
  const root = join(dir, '.krc/backup')
  const now = new Date()
  const to = join(root, new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace(/[:T]/g, '-'))
  if (existsSync(to)) return
  mkdirSync(to, { recursive: true })
  copyFileSync(join(dir, MARK), join(to, MARK))
  const from = join(dir, 'data/scenario')
  for (const f of readdirSync(from)) if (/\.(ks|txt)$/.test(f)) copyFileSync(join(from, f), join(to, f))
  for (const old of readdirSync(root).sort().slice(0, -BACKUPS)) rmSync(join(root, old), { recursive: true, force: true })
}

const SOUND_DIR = { bgm: 'bgm', se: 'sound', voice: 'voice' } as const
const AUDIO = /\.(ogg|opus|wav)$/i
export function listSounds(dir: string): Sounds {
  const list = (d: string) => {
    const p = join(dir, 'data', d)
    return existsSync(p) ? readdirSync(p).filter((f) => AUDIO.test(f) && !f.startsWith('ui_')).map((f) => basename(f, extname(f))).sort((a, b) => a.localeCompare(b, 'zh')) : []
  }
  return { bgm: list(SOUND_DIR.bgm), se: list(SOUND_DIR.se), voice: list(SOUND_DIR.voice) }
}

export const saveLayout = (dir: string, layout: Opened['layout']) => writeSafe(join(dir, '.krc/layout.json'), JSON.stringify(layout))

export function saveChapter(dir: string, file: string, text: string, encoding: Encoding) {
  if (!CHAPTER.test(file)) throw new Error(`剧本文件名不对：${file}`)
  writeSafe(inside(dir, 'data/scenario', file), encode(text, encoding))
}

/** 删除章节时把文件挪进备份目录，不直接抹掉。 */
export function trashChapter(dir: string, file: string) {
  const from = inside(dir, 'data/scenario', file)
  if (!CHAPTER.test(file) || !existsSync(from)) return
  const to = join(dir, '.krc/removed')
  mkdirSync(to, { recursive: true })
  renameSync(from, join(to, `${Date.now()}-${file}`))
  rmSync(`${from}.scn`, { force: true })
}

/** 音乐鉴赏里的曲目。返回有没有变化。 */
export const saveMusicList = (dir: string): boolean => writeIfChanged(join(dir, 'data/main/musiclist.csv'), csv(listSounds(dir).bgm.map((b) => `${b},${b}`)))
const crlf = (s: string) => BOM + s.replace(/\r?\n/g, '\r\n')
const csv = (rows: string[]) => crlf(`# ${GENERATED}\n${rows.map((r) => r + '\n').join('')}`)

/** 保存作品设定，并重新生成引擎配置。返回引擎配置有没有变化（变了要重启预览）。 */
export function saveProject(dir: string, p: Project): boolean {
  const data = join(dir, 'data')
  writeSafe(join(dir, MARK), JSON.stringify(p, null, 2))
  const chapters = p.chapters.map((c) => ({ ...c, base: basename(c.file, '.ks') }))
  const clean = (s: string) => s.replace(/[,"\r\n]/g, ' ')
  const out: [string, string][] = [
    ['main/envinit.tjs', crlf(envinit(p))],
    ['main/krc_settings.tjs', crlf(settingsTjs(p))],
    ['main/Config.tjs', configTjs(readFileSync(join(data, 'main/Config.tjs'), 'utf8'), p)],
    ['scenario/krc_values.ks', crlf(valuesKs(p))],
    ['scenario/!scnlist.txt', `# ${GENERATED}\r\n${p.chapters.map((c) => c.file + '\r\n').join('')}`],
    ['main/cglist.csv', csv(p.pictures.length ? p.pictures.map((c) => `page0,${c.name}`) : ['page0,black'])],
    ['main/replaylist.csv', csv(chapters.map((c) => `场景,${c.base},*,,${clean(c.title)}`))],
    ['main/flowchart.csv', csv(chapters.map((c) => `${c.base},,,${clean(c.title)}`))],
  ]
  return [...out.map(([f, s]) => writeIfChanged(join(data, f), s)), saveMusicList(dir)].some(Boolean)
}

// ------------------------------------------------------------------ 图片

const SPRITE = { w: 1200, h: 1620 }

/** 这次运行里每张立绘是按什么画的。没变就不重画，加一张表情图不用等整个角色。 */
const drawn = new Map<string, string>()

/** 生成一个角色的全部立绘。没有原图的表情用占位剪影。 */
export function renderCharacter(dir: string, p: Project, c: Character, template: string) {
  const out = join(dir, 'data/fgimage')
  const files = readdirSync(out).filter((f) => f.startsWith(`${c.id}_`))
  const wanted = new Set<string>()
  // 同一尺寸的表情图共用一个裁切范围，切换表情时才不会跳动
  const boxes = new Map<string, ReturnType<typeof bounds>>()
  const order = [...c.faces].sort((a, b) => Number(b.name === c.defaultFace) - Number(a.name === c.defaultFace))
  const put = (file: string, how: unknown[], draw: () => Bitmap) => {
    const at = join(out, file)
    const key = JSON.stringify(how)
    if (drawn.get(at) === key && existsSync(at)) return
    writeSafe(at, writePng(draw()))
    drawn.set(at, key)
  }
  for (const face of order) {
    const base = `${c.id}_0_${faceCode(c, face.name)}.png`
    const big = `${c.id}_2_${faceCode(c, face.name)}.png`
    wanted.add(base)
    if (face.original) wanted.add(big)
    if (!face.original) {
      const label = face.name === c.defaultFace ? c.name : `${c.name}·${face.name}`
      // 角色轮流用栞的两张图，两个人同时在场也分得清
      const n = Math.max(0, p.characters.findIndex((x) => x.id === c.id)) % 2
      const plain = p.theme.id === 'plain'
      put(base, [plain, n, c.color, label], () => drawSvg(roleHolder(originalArt(template).roles[n], label, c.color, plain)))
      continue
    }
    const src = readImage(inside(dir, 'originals', face.original))
    const key = `${src.width}x${src.height}`
    let box = boxes.get(key)
    if (!box) {
      const ref = order.find((f) => f.original)!
      const refImg = ref === face ? src : readImage(inside(dir, 'originals', ref.original!))
      box = refImg.width === src.width && refImg.height === src.height ? bounds(refImg) : bounds(src)
      boxes.set(key, box)
    }
    const scale = ((box.h / box.w > 2.2 ? 1560 : 1210) / box.h) * (c.size / 100)
    const at = (k: number): Bitmap =>
      place(src, SPRITE.w * k, SPRITE.h * k, (SPRITE.w / 2 - (box.x + box.w / 2) * scale) * k, (60 + c.offsetY - box.y * scale) * k, src.width * scale * k, src.height * scale * k)
    const how = [face.original, scale, box, c.offsetY]
    put(base, how, () => at(1))
    // 原图够大时另存一份近景用的大图，凑近时不糊
    if (scale >= 0.8) wanted.delete(big)
    else put(big, how, () => at(1.5))
  }
  for (const f of files) if (!wanted.has(f)) rmSync(join(out, f), { force: true })
}

/** 占位背景或占位 CG。 */
const HOLDER = { background: '#7f858d', evening: '#80695a', event: '#6e6a78' }
const placeholder = (p: Project, name: string, template: string, art: keyof typeof HOLDER): Bitmap =>
  drawSvg(sceneHolder(originalArt(template)[art], `${name}（占位${art === 'event' ? 'CG' : '背景'}）`, HOLDER[art], p.theme.id === 'plain'))

export function renderBackground(dir: string, p: Project, b: Background, template: string) {
  for (const time of ['day', 'eve', 'ngt'] as const) {
    const file = join(dir, 'data/bgimage', `${b.id}_${time}.png`)
    const original = b.originals[time]
    if (original) writeSafe(file, writePng(cover(readImage(inside(dir, 'originals', original)), 1920, 1080)))
    else if (time === 'day') writeSafe(file, writePng(placeholder(p, b.name, template, 'background')))
    else if (time === 'eve' && eveningHolder(b)) writeSafe(file, writePng(placeholder(p, b.name, template, 'evening')))
    else rmSync(file, { force: true })
  }
}

export function renderPicture(dir: string, p: Project, name: string, original: string | undefined, template: string) {
  const big = original ? cover(readImage(inside(dir, 'originals', original)), 1920, 1080) : placeholder(p, name, template, 'event')
  writeSafe(join(dir, 'data/evimage', `${name}.png`), writePng(big))
  writeSafe(join(dir, 'data/thum', `thum_${name}.png`), writePng(cover(big, 208, 117)))
}

/** 删掉一个角色或背景生成的图片；导入的原图留在 originals/ 里。 */
export function removeImages(dir: string, prefix: string) {
  if (!/^[cb]\d+$/.test(prefix)) throw new Error('编号不对')
  for (const d of ['fgimage', 'bgimage']) for (const f of readdirSync(join(dir, 'data', d))) if (f.startsWith(`${prefix}_`)) rmSync(join(dir, 'data', d, f), { force: true })
}

export function soundFile(dir: string, kind: keyof Sounds, name: string): string | null {
  const d = join(dir, 'data', SOUND_DIR[kind] ?? '')
  const f = kind in SOUND_DIR && existsSync(d) ? readdirSync(d).find((x) => AUDIO.test(x) && basename(x, extname(x)) === name) : undefined
  return f ? inside(d, f) : null
}

export function removeSound(dir: string, kind: keyof Sounds, name: string) {
  const d = join(dir, 'data', SOUND_DIR[kind])
  for (const f of readdirSync(d)) if (AUDIO.test(f) && basename(f, extname(f)) === name) rmSync(inside(d, f), { force: true })
}

export function removePicture(dir: string, name: string) {
  rmSync(inside(dir, 'data/evimage', `${name}.png`), { force: true })
  rmSync(inside(dir, 'data/thum', `thum_${name}.png`), { force: true })
}

/** 这一份软件带没带现成角色栞的立绘。 */
export const hasSample = (template: string): boolean => existsSync(join(template, '../art/shiori-sailor.png')) && existsSync(join(template, '../art/shiori-winter.png'))
/** 现成角色栞的两张立绘，复制进作品。 */
export const sampleFaces = (dir: string, template: string): Face[] =>
  [['水手服', 'shiori-sailor'], ['冬装', 'shiori-winter']].map(([name, f]) => ({ name, original: keepOriginal(dir, join(template, `../art/${f}.png`)) }))

/** 把外部图片复制进 originals/。每次都用新名字，撤销时旧图还在。返回文件名。png 是已经转好格式的内容。 */
export function keepOriginal(dir: string, source: string, png?: Uint8Array): string {
  const ext = png ? '.png' : extname(source).toLowerCase()
  const file = `${basename(source, extname(source)).replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40)}_${Date.now().toString(36)}${ext}`
  const at = join(dir, 'originals', file)
  writeSafe(at, png ?? readFileSync(source))
  // 坏文件多半解出一片空白，这里就拦下，免得收进来才发现
  try {
    const { data } = readImage(at)
    if (!data.some((v, i) => i % 4 === 3 && v > 0)) throw new Error('这张图片是空白的，文件可能坏了')
  } catch (e) {
    rmSync(at, { force: true })
    throw e
  }
  return file
}

/** opus 是已经转好格式的内容；同名的旧文件会被换掉，不管原来是哪种格式。 */
export function importSound(dir: string, kind: 'bgm' | 'se' | 'voice', source: string, opus?: Uint8Array): string {
  const name = basename(source, extname(source)).replace(/[\s=\[\]"'`&%;,]+/g, '_')
  // 先读再删：来源可能就是作品里的同一个文件
  const data = opus ?? readFileSync(source)
  mkdirSync(join(dir, 'data', SOUND_DIR[kind]), { recursive: true })
  removeSound(dir, kind, name)
  writeSafe(inside(dir, 'data', SOUND_DIR[kind], name + (opus ? '.opus' : extname(source).toLowerCase())), data)
  return name
}

/** 缺了生成图片的角色、背景和 CG（比如从别处拷来时漏了），打开时补上。返回缺了原图、补不上的。 */
export function repair(dir: string, p: Project, template: string): string[] {
  const has = (f: string) => existsSync(join(dir, 'data', f))
  return redraw([
    ...p.characters.filter((c) => !c.faces.every((f) => has(`fgimage/${c.id}_0_${faceCode(c, f.name)}.png`))).map((c) => ({ name: c.name, draw: () => renderCharacter(dir, p, c, template) })),
    ...p.backgrounds.filter((b) => !has(`bgimage/${b.id}_day.png`)).map((b) => ({ name: b.name, draw: () => renderBackground(dir, p, b, template) })),
    ...p.pictures.filter((c) => !has(`evimage/${c.name}.png`) || !has(`thum/thum_${c.name}.png`)).map((c) => ({ name: c.name, draw: () => renderPicture(dir, p, c.name, c.original, template) })),
  ])
}

export function renderAll(dir: string, p: Project, template: string) {
  redraw([
    ...p.characters.map((c) => ({ name: c.name, draw: () => renderCharacter(dir, p, c, template) })),
    ...p.backgrounds.map((b) => ({ name: b.name, draw: () => renderBackground(dir, p, b, template) })),
    ...p.pictures.map((c) => ({ name: c.name, draw: () => renderPicture(dir, p, c.name, c.original, template) })),
  ])
  applyTheme(p, template, join(dir, 'data'))
}
