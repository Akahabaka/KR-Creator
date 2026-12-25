import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, nativeImage, nativeTheme, net, protocol, screen, shell } from 'electron'
import { EDITS, type Api, type Events, type Recent, type SoundKind } from '../core/api.ts'
import { folderName } from '../core/names.ts'
import { parseProject } from '../core/project.ts'
import type { Media } from '../renderer/media.ts'
import { readDraftFile } from './draft.ts'
import { exportGame, exportSource } from './export.ts'
import { Preview } from './preview.ts'
import { turned } from './imaging.ts'
import * as files from './project.ts'
import type { Jobs } from './worker.ts'
import createImageWorker from './worker?nodeWorker'

const res = (...p: string[]) => join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources'), ...p)
// 自动测试用单独的设置目录，不影响用户自己的记录
if (process.env.KRC_USERDATA) app.setPath('userData', process.env.KRC_USERDATA)
if (!app.requestSingleInstanceLock()) app.quit()

protocol.registerSchemesAsPrivileged([{ scheme: 'krc', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

let win: BrowserWindow | null = null
/** 当前打开的作品文件夹。所有写操作只在它里面进行。 */
let dir = ''
const send = <K extends keyof Events>(name: K, data: Events[K]) => {
  if (win && !win.isDestroyed()) win.webContents.send(name, data)
}
const work = () => {
  if (!dir) throw new Error('还没有打开作品')
  return dir
}

/** 引擎读不了路径里带 & 的文件，会说找不到 startup.tjs。先用看得懂的话拦下来。 */
const playable = (d: string) => {
  if (d.includes('&')) throw new Error(`引擎读不了带“&”的文件夹，请先改名或换个地方：${d}`)
  return d
}

// ------------------------------------------------------------------ 图片线程

let seq = 0
const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void }>()
let worker: ReturnType<typeof createImageWorker> | null = null
function job<K extends keyof Jobs>(name: K, ...args: Parameters<Jobs[K]>): Promise<ReturnType<Jobs[K]>> {
  if (!worker) {
    worker = createImageWorker({ workerData: { template: res('template'), fonts: res('fonts') } })
    worker.on('message', ({ id, value, error }: { id: number; value: unknown; error?: string }) => {
      const w = waiting.get(id)
      waiting.delete(id)
      if (error === undefined) w?.done(value)
      else w?.fail(new Error(error))
    })
    const lost = () => {
      worker = null
      for (const w of waiting.values()) w.fail(new Error('处理图片时出错了，请再试一次'))
      waiting.clear()
    }
    worker.on('error', lost)
    worker.on('exit', lost)
  }
  const id = ++seq
  return new Promise((done, fail) => {
    waiting.set(id, { done: done as (v: unknown) => void, fail })
    worker!.postMessage({ id, name, args })
  })
}
/** 会改图片的活：完成后让预览清缓存。 */
async function imageJob<K extends keyof Jobs>(text: string, name: K, ...args: Parameters<Jobs[K]>) {
  send('progress', { job: 'images', text })
  try {
    return await job(name, ...args)
  } finally {
    preview.imagesChanged = true
    send('progress', null)
  }
}

// ------------------------------------------------------------------ 设置与最近打开

const settingsFile = () => join(app.getPath('userData'), 'settings.json')
interface Settings {
  recent: Recent[]
  parent?: string
  window?: { x: number; y: number; width: number; height: number; max: boolean }
  look?: 'system' | 'light' | 'dark'
  /** 可以运行的作品的编号：在这台电脑上新建的，和用户说过信得过的。 */
  trusted?: string[]
  zoom?: number
}
let settings: Settings = { recent: [] }
const loadSettings = () => {
  try {
    settings = { ...settings, ...(JSON.parse(readFileSync(settingsFile(), 'utf8')) as Settings) }
  } catch {
    // 第一次运行
  }
  // 以前打开过的都算信得过
  settings.trusted ??= settings.recent.flatMap(({ dir: d }) => {
    try {
      return parseProject(readFileSync(join(d, files.MARK), 'utf8'))?.saveId ?? []
    } catch {
      return []
    }
  })
}
/** 界面能放大缩小到的几档。 */
const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]
/** 放大以后至少还要剩这么宽，再窄就排不下了。 */
const ROOM = 700
/** 眼下该用的倍数：窗口比用户选的倍数窄，就先用排得下的，拉宽了再回去。 */
const zoomNow = () => {
  const want = ZOOMS.includes(settings.zoom!) ? settings.zoom! : 1
  const wide = win?.getContentSize()[0] ?? Infinity
  return ZOOMS.findLast((z) => z <= want && (z <= 1 || wide / z >= ROOM))!
}

const saveSettings = () => files.writeSafe(settingsFile(), JSON.stringify(settings))
/** 现在这部作品的编号。 */
let current = ''
const trust = (id: string) => (settings.trusted = [id, ...settings.trusted!.filter((x) => x !== id)].slice(0, 500))
/** 播放和导出都会运行作品里的脚本，别人的作品要用户点过头才行。 */
const trusted = (d: string) => {
  if (!settings.trusted!.includes(current)) throw new Error('这部作品还没有确认过信得过，先不运行')
  return playable(d)
}
function opened(o: ReturnType<typeof files.openProject>) {
  dir = o.dir
  current = o.project.saveId
  o.trusted = settings.trusted!.includes(current)
  o.sample = files.hasSample(res('template'))
  mtimes.clear()
  for (const f of Object.keys(o.files)) mtimes.set(f, stamp(f))
  settings.recent = [{ dir: o.dir, title: o.project.title, at: Date.now() }, ...settings.recent.filter((r) => r.dir !== o.dir)].slice(0, 12)
  saveSettings()
  win?.setTitle(`${o.project.title} - KR Creator`)
  return o
}

/** 上次读写时各剧本文件的修改时间，用来发现外部改动。 */
const mtimes = new Map<string, number>()
const stamp = (file: string) => {
  try {
    return statSync(join(dir, 'data/scenario', file)).mtimeMs
  } catch {
    return 0
  }
}

const preview = new Preview({
  exe: res('engine/krkrz.exe'),
  boundsFile: join(app.getPath('userData'), 'preview-window.json'),
  send,
  mute: !!process.env.KRC_MUTE,
  place: () => {
    const a = screen.getDisplayMatching(win!.getBounds()).workArea
    const scale = screen.getDisplayMatching(win!.getBounds()).scaleFactor
    const width = Math.round(Math.min(960, a.width * 0.42) * scale)
    const height = Math.round((width * 9) / 16) + 30
    return { x: Math.round((a.x + a.width) * scale) - width - 24, y: Math.round((a.y + a.height) * scale) - height - 48, width, height }
  },
})

/** 让界面那边的浏览器内核转换格式（renderer/media.ts）。打不开返回 null。 */
const convert = (kind: keyof Media, from: string): Promise<Uint8Array | null> => win!.webContents.executeJavaScript(`krcMedia.${kind}(${JSON.stringify(readFileSync(from).toString('base64'))})`)

const AUDIO_KEEP = ['ogg', 'opus', 'wav']
const AUDIO_TYPES = [...AUDIO_KEEP, 'mp3', 'm4a', 'aac', 'flac', 'webm']
/** 增删声音之后：音乐鉴赏的曲目跟着变，开着的预览下次要重启。 */
const soundsNow = () => {
  if (files.saveMusicList(work())) preview.stale = true
  return files.listSounds(dir)
}
/** 收下一段声音。引擎能直接播的原样保存，别的转成 OPUS。 */
async function takeSound(kind: SoundKind, from: string) {
  const ext = extname(from).slice(1).toLowerCase()
  if (!AUDIO_TYPES.includes(ext)) throw new Error('声音只支持 MP3、OGG、OPUS、WAV、M4A、AAC、FLAC')
  if (AUDIO_KEEP.includes(ext)) return files.importSound(work(), kind, from)
  if (statSync(from).size > 100e6) throw new Error('这个声音文件太大了（超过 100 MB）')
  send('progress', { job: 'images', text: `正在转换 ${basename(from)}` })
  try {
    const opus = await convert('audio', from)
    if (!opus) throw new Error(`打不开 ${basename(from)}，文件可能坏了`)
    files.importSound(work(), kind, from, opus)
  } finally {
    send('progress', null)
  }
}

const IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']
const IMAGE_FILTER = [{ name: '图片', extensions: IMAGE_TYPES }]
/** 收下一张图。PNG 和 JPG 原样保存，别的格式借浏览器内核转成 PNG。 */
async function takeImage(from: string): Promise<string> {
  const ext = extname(from).slice(1).toLowerCase()
  if (!IMAGE_TYPES.includes(ext)) throw new Error('图片只支持 PNG、JPG、WebP、GIF、BMP、AVIF')
  if (statSync(from).size > 80e6) throw new Error('图片太大了（超过 80 MB）')
  if (/^(png|jpe?g)$/.test(ext) && !turned(readFileSync(from))) return job('keepOriginal', work(), from)
  const png = await convert('image', from)
  if (!png) throw new Error('打不开这张图片，文件可能坏了')
  return job('keepOriginal', work(), from, png)
}
const pick = async (o: Electron.OpenDialogOptions) => {
  const r = await dialog.showOpenDialog(win!, o)
  return r.canceled ? null : r.filePaths
}

/** 这个文件夹能不能打开，不能就报原因。什么也不改。 */
const look = (d: string) => {
  if (!existsSync(join(d, files.MARK)) && !existsSync(join(d, '.krc/backup'))) throw new Error(`这个文件夹不是 KR Creator 的作品（缺少 ${files.MARK}）`)
  files.refuseNewer(d, res('template'))
}

const api: { [K in keyof Api]: (...a: Parameters<Api[K]>) => Awaited<ReturnType<Api[K]>> | ReturnType<Api[K]> } = {
  version: () => app.getVersion(),
  openLicenses: async () => {
    const why = await shell.openPath(res('THIRD-PARTY.txt'))
    if (why) throw new Error(why)
  },
  setLook: (look) => {
    nativeTheme.themeSource = look
    win?.setBackgroundColor(backdrop())
    if (settings.look === look) return
    settings.look = look
    saveSettings()
  },
  zoom: (step) => {
    const i = ZOOMS.indexOf(zoomNow()) + Math.sign(step)
    const next = step ? ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))] : 1
    if (step > 0 && win!.getContentSize()[0] / next < ROOM) throw new Error('窗口太窄，再放大就排不下了。先把窗口拉宽一点')
    win!.webContents.setZoomFactor(next)
    if (next !== settings.zoom) {
      settings.zoom = next
      saveSettings()
    }
    return next
  },
  fullScreen: () => win?.setFullScreen(!win.isFullScreen()),
  edit: (what) => {
    if (EDITS.includes(what)) win?.webContents[what]()
  },
  recent: () => settings.recent,
  restart: () => {
    lost = dir
    show()
  },
  recover: () => {
    const d = lost
    lost = ''
    return d
  },
  forget: (d) => {
    settings.recent = settings.recent.filter((r) => r.dir !== d)
    saveSettings()
  },
  defaultParent: () => settings.parent ?? join(app.getPath('documents'), 'KR Creator 作品'),
  pickFolder: async (title, from) => (await pick({ title, properties: ['openDirectory', 'createDirectory'], ...(from ? { defaultPath: from } : {}) }))?.[0] ?? null,
  create: async (parent, title) => {
    const folder = folderName(title)
    if (!folder) throw new Error('作品名里至少要有一个能做文件夹名的字')
    // 卸载和更新都会清空软件自己的文件夹，作品放进去会一起没了
    const home = relative(dirname(app.getPath('exe')), resolve(parent))
    if (app.isPackaged && !home.startsWith('..') && !isAbsolute(home)) throw new Error('这是软件自己的文件夹，卸载或更新软件时里面的东西会被删掉。请换个地方放作品')
    playable(resolve(parent))
    settings.parent = parent
    const o = await job('createProject', resolve(parent, folder), title.trim())
    trust(o.project.saveId)
    return opened(o)
  },
  check: (d) => look(resolve(d)),
  open: async (d) => {
    await preview.stop()
    look(resolve(d))
    const o = files.openProject(resolve(d))
    files.backup(o.dir)
    const lost = files.outdated(o.dir, res('template')) ? await imageJob('正在更新作品里的引擎文件', 'upgrade', o.dir, o.project) : []
    if (o.added.length || o.notes.length) files.saveProject(o.dir, o.project)
    lost.push(...(await job('repair', o.dir, o.project)))
    if (lost.length) o.notes.push(`找不到${[...new Set(lost)].map((x) => `“${x}”`).join('、')}的原图，先沿用旧的画面。到“角色”或“素材”里重新加一次图就好`)
    return opened(o)
  },
  trust: () => {
    work()
    trust(current)
    saveSettings()
  },
  close: async () => {
    await preview.stop()
    dir = ''
    win?.setTitle('KR Creator')
  },
  saveChapter: (file, text, encoding, force) => {
    work()
    const known = mtimes.get(file)
    if (!force && known && stamp(file) && stamp(file) !== known) return false
    // 新章节碰上了别处放进来的同名文件：先挪走，不盖掉
    if (!known) files.trashChapter(dir, file)
    files.saveChapter(dir, file, text, encoding)
    mtimes.set(file, stamp(file))
    return true
  },
  removeChapter: (file) => {
    files.trashChapter(work(), file)
    mtimes.delete(file)
  },
  saveProject: (p) => {
    if (files.saveProject(work(), p)) preview.stale = true
    const r = settings.recent.find((x) => x.dir === dir)
    if (r && r.title !== p.title) {
      r.title = p.title
      saveSettings()
      win?.setTitle(`${p.title} - KR Creator`)
    }
  },
  saveLayout: (l) => files.saveLayout(work(), l),
  changedOutside: () => {
    const out: Awaited<ReturnType<Api['changedOutside']>> = {}
    if (!dir) return out
    for (const [f, t] of mtimes) {
      const now = stamp(f)
      if (!now || now === t) continue
      out[f] = files.readChapter(dir, f)
      mtimes.set(f, now)
    }
    return out
  },
  importImage: async (source) => {
    const from = source ?? (await pick({ title: '选择图片', properties: ['openFile'], filters: IMAGE_FILTER }))?.[0]
    return from ? takeImage(from) : null
  },
  sampleFaces: () => job('sampleFaces', work()),
  importSounds: async (kind, sources) => {
    const list = sources ?? (await pick({ title: '选择声音文件', properties: ['openFile', 'multiSelections'], filters: [{ name: '声音', extensions: AUDIO_TYPES }] })) ?? []
    for (const s of list) await takeSound(kind, s)
    return soundsNow()
  },
  removeSound: (kind, name) => {
    files.removeSound(work(), kind, name)
    return soundsNow()
  },
  renderCharacter: (p, c) => imageJob(`正在准备${c.name}的立绘`, 'renderCharacter', work(), p, c),
  renderBackground: (p, id) => imageJob('正在准备背景', 'renderBackground', work(), p, id),
  renderPicture: (p, name) => imageJob('正在准备 CG', 'renderPicture', work(), p, name),
  removeImages: (prefix) => job('removeImages', work(), prefix),
  removePicture: (name) => job('removePicture', work(), name),
  applyTheme: async (p, scope) => {
    await imageJob(scope === 'all' ? '正在更换界面外观' : '正在更新标题画面', 'applyTheme', work(), p, scope === 'title')
    if (scope === 'all') preview.stale = true
  },
  play: (req) => preview.play(trusted(work()), req),
  stopPreview: () => preview.stop(),
  setPreviewOnTop: (on) => preview.setOnTop(on),
  readDraft: async (source) => {
    const from = source ?? (await pick({ title: '选择写好的稿子', properties: ['openFile'], filters: [{ name: '稿子', extensions: ['txt', 'md', 'docx'] }] }))?.[0]
    return from ? readDraftFile(from) : null
  },
  exportGame: async (p) => {
    const d = trusted(work())
    try {
      const cache = join(app.getPath('userData'), 'export-cache')
      mkdirSync(cache, { recursive: true })
      const icon = await job('renderIcon', d, p)
      return await exportGame(d, p, icon, { tool: res('release/kagex-release.exe'), engines: res('release/engines'), cache, notices: res('notices') }, (text) => send('progress', { job: 'export', text }))
    } finally {
      send('progress', null)
    }
  },
  exportSource: async (p) => {
    const d = playable(work())
    try {
      const icon = await job('renderIcon', d, p)
      const folder = await exportSource(d, p, icon, { tool: res('release/kagex-release.exe'), engines: res('release/engines'), engine: res('engine'), notices: res('notices') }, (text) => send('progress', { job: 'export', text }))
      return { folder, code: !!app.getApplicationNameForProtocol('vscode://') }
    } finally {
      send('progress', null)
    }
  },
  openInCode: (folder) => shell.openExternal(`vscode://file${pathToFileURL(files.inside(work(), folder)).pathname}/`),
  reveal: (path) => {
    const at = settings.recent.some((r) => r.dir === path) ? path : files.inside(work(), path)
    if (!existsSync(at)) throw new Error(`找不到 ${at}，可能已经移走或删掉了`)
    shell.showItemInFolder(at)
  },
  revealSound: (kind, name) => {
    const at = files.soundFile(work(), kind, name)
    if (!at) throw new Error(`找不到“${name}”的声音文件`)
    shell.showItemInFolder(at)
  },
  openWorkFile: async (rel) => {
    const err = await shell.openPath(files.inside(work(), rel))
    if (err) throw new Error(err)
  },
}

ipcMain.handle('call', async (event, name: keyof Api, args: unknown[]) => {
  // 只听自己界面的话
  if (event.sender !== win?.webContents || !Object.hasOwn(api, name)) throw new Error('不允许的调用')
  try {
    return { value: await (api[name] as (...a: unknown[]) => unknown)(...args) }
  } catch (e) {
    return { error: files.plainFileError(e) }
  }
})

/** 界面里的缩略图：krc://img/data/bgimage/b01_day.png?w=320 */
async function serveImage(url: URL): Promise<Response> {
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
  if (url.host === 'sound') {
    const [kind, name] = rel.split('/')
    const file = files.soundFile(work(), kind as 'bgm', name)
    return file ? net.fetch(pathToFileURL(file).href) : new Response(null, { status: 404 })
  }
  const theme = url.host === 'art'
  if (!theme && !/^(data|originals|\.krc)\//.test(rel)) return new Response(null, { status: 403 })
  const file = theme ? files.inside(res('art'), rel) : files.inside(work(), rel)
  const w = Number(url.searchParams.get('w')) || 0
  if (!w) return net.fetch(pathToFileURL(file).href)
  const img = nativeImage.createFromPath(file)
  if (img.isEmpty()) return new Response(null, { status: 404 })
  const size = img.getSize()
  const crop = url.searchParams.get('crop')?.split(',').map(Number)
  const cut = crop?.length === 4 && crop.every(Number.isFinite) && crop[0] + crop[2] <= size.width && crop[1] + crop[3] <= size.height ? img.crop({ x: crop[0], y: crop[1], width: crop[2], height: crop[3] }) : img
  const small = cut.getSize().width > w ? cut.resize({ width: w, quality: 'good' }) : cut
  return new Response(new Uint8Array(small.toPNG()), { headers: { 'content-type': 'image/png', 'cache-control': 'no-store' } })
}

/** 界面出错时开着的作品，重新载入后接着打开。 */
let lost = ''
/** 重新载入界面。 */
let show = () => {}
const crashes: number[] = []

/** 界面画出来之前先露出的底色，和 app.css 的 --bg 一致。 */
const backdrop = () => (nativeTheme.shouldUseDarkColors ? '#121314' : '#ffffff')

function createWindow() {
  const s = settings.window
  nativeTheme.themeSource = settings.look ?? 'system'
  win = new BrowserWindow({
    width: s?.width ?? 1440,
    height: s?.height ?? 900,
    ...(s && screen.getAllDisplays().some((d) => s.x >= d.bounds.x - 50 && s.y >= d.bounds.y - 50 && s.x < d.bounds.x + d.bounds.width - 100 && s.y < d.bounds.y + d.bounds.height - 100) ? { x: s.x, y: s.y } : {}),
    minWidth: 1040,
    minHeight: 640,
    show: false,
    title: 'KR Creator',
    backgroundColor: backdrop(),
    icon: res('icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, zoomFactor: zoomNow() },
  })
  win.setMenu(null)
  if (s?.max) win.maximize()
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.on('did-finish-load', () => win?.webContents.setZoomFactor(zoomNow()))
  show = () => {
    const url = process.env.ELECTRON_RENDERER_URL
    if (!app.isPackaged && url) void win?.loadURL(url)
    else void win?.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }
  // 界面进程崩了会只剩一片空白：重新载入，回到刚才的作品
  win.webContents.on('render-process-gone', (_, { reason, exitCode }) => {
    if (reason === 'clean-exit') return
    console.error(`界面进程退出：${reason} ${exitCode}`)
    const now = Date.now()
    if (crashes.push(now) > 3 && now - crashes.at(-4)! < 60000) {
      dialog.showErrorBox('KR Creator 出错了', '界面连着几次意外关闭，软件先退出。写好的内容存在作品文件夹里，重新打开就能接着写。')
      return win?.destroy()
    }
    lost = dir
    setTimeout(show, 300)
  })
  win.webContents.on('before-input-event', (_, input) => {
    if (!app.isPackaged && input.type === 'keyDown' && input.key === 'F12') win?.webContents.toggleDevTools()
  })
  let done = false
  let leaving = false
  win.on('resize', () => {
    const { webContents: w } = win!
    if (!win!.isMinimized() && Math.abs(w.getZoomFactor() - zoomNow()) > 0.001) w.setZoomFactor(zoomNow())
  })
  win.on('close', (e) => {
    const w = win!
    settings.window = { ...w.getNormalBounds(), max: w.isMaximized() }
    saveSettings()
    if (done || !dir || w.webContents.isCrashed()) return
    // 先让界面把没存的存好；一直没回应也不拦着
    e.preventDefault()
    if (leaving) return
    leaving = true
    const finish = () => {
      if (done) return
      done = true
      void preview.stop().finally(() => w.destroy())
    }
    const timer = setTimeout(finish, 5000)
    const answer = (_: unknown, state: 'busy' | 'stay' | 'go') => {
      clearTimeout(timer)
      if (state === 'busy') return
      ipcMain.off('leaving', answer)
      leaving = false
      if (state === 'go') finish()
    }
    ipcMain.on('leaving', answer)
    send('closing', null)
  })
  win.on('closed', () => (win = null))
  show()
}

app.on('second-instance', () => {
  if (win?.isMinimized()) win.restore()
  win?.focus()
})
app.on('window-all-closed', () => app.quit())
void app.whenReady().then(() => {
  loadSettings()
  protocol.handle('krc', async (req) => {
    try {
      return await serveImage(new URL(req.url))
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  createWindow()
})
