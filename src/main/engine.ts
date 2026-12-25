// 预览引擎：启动、跳转到某一句、回报播放位置和报错。
// 通道约定：把 TJS 写进 cmd.tmp 再改名为 cmd；引擎执行后写出 resp（JSON）。
// 上游记录：返回字符串或对象会和主线程抢引用计数，所以只让通道返回数字 0，
// 真正的结果由引擎主线程写进 result.txt。
import { spawn, type ChildProcess } from 'node:child_process'
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const tjsString = (s: string) => `'${s.replace(/[\\']/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n')}'`
const slashes = (p: string) => p.replaceAll('\\', '/')

export interface Where {
  file: string
  scene: string
  index: number
  waiting: boolean
}
export interface EngineOptions {
  exe: string
  data: string
  /** 放通道、日志、预览剧本和预览存档的目录。 */
  work: string
  mute?: boolean
  bounds?: { x: number; y: number; width: number; height: number }
}

const BAD = /Script exception raised|スクリプトで例外が発生しました|触发脚本异常|script exception :|Scenario conversion error:/
/** 日志里最多留意的行数；引擎的一条报错会带好几行说明。 */
const DETAIL = 6

export class Engine {
  readonly previewDir: string
  private chan: string
  private log: string
  private proc: ChildProcess
  private seq = 0
  private queue: Promise<unknown> = Promise.resolve()
  private logPos = 0
  private logRest = ''
  private stopping = false
  /** 引擎弹出的对话框内容。 */
  readonly modals: string[] = []
  onExit: (code: number | null, expected: boolean) => void = () => {}
  private opt: EngineOptions

  constructor(opt: EngineOptions) {
    this.opt = opt
    this.chan = join(opt.work, 'repl')
    this.previewDir = join(opt.work, 'scenario')
    this.log = join(opt.work, 'engine.log')
    rmSync(this.chan, { recursive: true, force: true })
    for (const d of [this.chan, this.previewDir, join(opt.work, 'savedata')]) mkdirSync(d, { recursive: true })
    const fd = openSync(this.log, 'w')
    this.proc = spawn(
      opt.exe,
      [opt.data, `-datapath=${slashes(join(opt.work, 'savedata'))}/`, `-replfile=${this.chan}`, '-replmodaltimeout=0', `-krcpreview=${slashes(this.previewDir)}/`],
      { stdio: ['ignore', fd, fd], env: { ...process.env, ...(opt.mute ? { SDL_AUDIO_DRIVER: 'dummy' } : {}) } },
    )
    closeSync(fd)
    this.proc.on('exit', (code) => this.onExit(code, this.stopping))
    this.proc.on('error', () => this.onExit(null, false))
  }

  get alive() {
    return this.proc.pid !== undefined && this.proc.exitCode === null && this.proc.signalCode === null
  }

  private async raw(cmd: string, timeout: number) {
    const resp = join(this.chan, 'resp')
    rmSync(resp, { force: true })
    writeFileSync(join(this.chan, 'cmd.tmp'), cmd, 'utf8')
    renameSync(join(this.chan, 'cmd.tmp'), join(this.chan, 'cmd'))
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (!this.alive) throw new Error('预览窗口已经关闭')
      this.answerModal()
      if (existsSync(resp)) {
        await sleep(5)
        try {
          const j = JSON.parse(readFileSync(resp, 'utf8')) as { ok: boolean; error?: string }
          rmSync(resp, { force: true })
          return j
        } catch {
          // 还没写完，下一轮再读
        }
      }
      await sleep(10)
    }
    throw new Error('预览引擎没有回应')
  }

  private answerModal() {
    const p = join(this.chan, 'modal')
    if (!existsSync(p) || existsSync(join(this.chan, 'modalresp'))) return
    const req = readFileSync(p, 'utf8')
    if (!req) return
    this.modals.push(req)
    writeFileSync(join(this.chan, 'modalresp.tmp'), req.includes('"confirm"') ? 'no' : '')
    renameSync(join(this.chan, 'modalresp.tmp'), join(this.chan, 'modalresp'))
  }

  /** 执行一段 TJS 函数体，返回其 return 值的字符串形式。指令按先后排队。 */
  tjs(body: string, timeout = 15000): Promise<string> {
    const run = async () => {
      const out = join(this.chan, 'result.txt')
      const id = `#${++this.seq}`
      const j = await this.raw(`(function(r) { var a = ['${id}', (string)r]; a.save(${tjsString(slashes(out))}); return 0; })((function() {\n${body}\n})())`, timeout)
      if (!j.ok) throw new Error(j.error || '引擎没有执行成功')
      const [head, ...rest] = readFileSync(out).subarray(2).toString('utf16le').split(/\r?\n/)
      if (head !== id) throw new Error('引擎的回应对不上')
      return rest.join('\n').replace(/\n$/, '')
    }
    const p = this.queue.then(run, run)
    this.queue = p.catch(() => {})
    return p
  }

  /** 等到标题画面出现。 */
  async ready(timeout = 40000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (!this.alive) throw new Error('引擎没能启动')
      const bad = this.errors()
      if (bad.length) throw new Error(bad[0])
      const ok = await this.tjs('return (typeof global.kag == "Object" && kag !== void && typeof global.krcPlay == "Object" && kag.conductor.curStorage == "title.ks") ? 1 : 0;').catch(() => '0')
      if (ok === '1') {
        const b = this.opt.bounds
        if (b) await this.tjs(`kag.setInnerSize(${b.width}, ${b.height}); kag.setPos(${b.x}, ${b.y}); return 0;`).catch(() => {})
        return
      }
      await sleep(40)
    }
    throw new Error('引擎启动超时')
  }

  play(file: string, scene: string, index: number) {
    return this.tjs(`krcPlay(${tjsString(file)}, ${tjsString(scene)}, ${index}); return 0;`)
  }

  async where(): Promise<Where | null> {
    const [file, scene, index, waiting] = (await this.tjs('return krcWhere();', 4000)).split('|')
    return file ? { file, scene, index: Number(index) || 0, waiting: waiting === '1' || waiting === 'true' } : null
  }

  /** 上次调用之后日志里新出现的报错。 */
  errors(): string[] {
    if (!existsSync(this.log)) return []
    const fd = openSync(this.log, 'r')
    try {
      const size = fstatSync(fd).size
      if (size <= this.logPos) return []
      const buf = Buffer.alloc(size - this.logPos)
      readSync(fd, buf, 0, buf.length, this.logPos)
      this.logPos = size
      const lines = (this.logRest + buf.toString('utf8')).split(/\r?\n/)
      this.logRest = lines.pop() ?? ''
      const out: string[] = []
      lines.forEach((l, i) => {
        if (BAD.test(l)) out.push(lines.slice(i, i + DETAIL).join('\n'))
      })
      return out
    } finally {
      closeSync(fd)
    }
  }

  async shot(file: string) {
    rmSync(file, { force: true })
    await this.tjs(`Agent.captureScreen(${tjsString(slashes(file))}); return 0;`)
    for (let i = 0, last = -1; i < 100; i++) {
      await sleep(60)
      const size = existsSync(file) ? statSync(file).size : -1
      if (size > 1000 && size === last) return
      last = size
    }
    throw new Error('截图没有生成')
  }

  async stop() {
    this.stopping = true
    if (!this.alive) return
    this.proc.kill()
    for (let i = 0; i < 100 && this.alive; i++) await sleep(20)
  }
}
