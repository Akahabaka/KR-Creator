// M0 原型：启动引擎，经 REPL 文件通道发指令。
// 通道约定：把 TJS 写进 cmd.tmp 再改名为 cmd；引擎执行后写出 resp（JSON）。
// 上游记录：返回字符串或对象会和主线程抢引用计数，所以这里只让通道返回数字 0，
// 真正的结果由引擎主线程写进 result.txt。
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const tjsPath = (p: string) => p.replaceAll('\\', '/').replaceAll("'", "\\'")

export class Engine {
  readonly chan: string
  readonly save: string
  readonly modals: string[] = []
  private proc: ChildProcess
  private seq = 0
  private log: string

  constructor(exe: string, data: string | null, work: string, opt: { visible?: boolean; before?: string[]; env?: Record<string, string> } = {}) {
    rmSync(work, { recursive: true, force: true })
    this.chan = join(work, 'repl')
    this.save = join(work, 'savedata')
    this.log = join(work, 'engine.log')
    mkdirSync(this.chan, { recursive: true })
    mkdirSync(this.save, { recursive: true })
    const fd = openSync(this.log, 'w')
    this.proc = spawn(
      exe,
      [...(opt.before ?? []), ...(data ? [data] : []), `-datapath=${this.save}/`, `-replfile=${this.chan}`, '-replmodaltimeout=0'],
      {
        stdio: ['ignore', fd, fd],
        env: {
          ...process.env,
          SDL_AUDIO_DRIVER: 'dummy',
          ...(opt.visible ? {} : { SDL_VIDEO_DRIVER: 'offscreen' }),
          ...opt.env,
        },
      },
    )
  }

  get alive() {
    return this.proc.exitCode === null && this.proc.signalCode === null
  }

  private async raw(cmd: string, timeout: number) {
    const resp = join(this.chan, 'resp')
    rmSync(resp, { force: true })
    writeFileSync(join(this.chan, 'cmd.tmp'), cmd, 'utf8')
    renameSync(join(this.chan, 'cmd.tmp'), join(this.chan, 'cmd'))
    const end = Date.now() + timeout
    while (Date.now() < end) {
      if (!this.alive) throw new Error(`引擎已退出（${this.proc.exitCode}）`)
      this.answerModal()
      if (existsSync(resp)) {
        await sleep(5)
        try {
          const j = JSON.parse(readFileSync(resp, 'utf8'))
          rmSync(resp, { force: true })
          return j as { ok: boolean; error?: string }
        } catch {
          // 还没写完，下一轮再读
        }
      }
      await sleep(10)
    }
    throw new Error(`引擎在 ${timeout} ms 内没有回应`)
  }

  /** 引擎弹出系统对话框（通常是报错）时记下来并关掉。 */
  private answerModal() {
    const p = join(this.chan, 'modal')
    if (!existsSync(p) || existsSync(join(this.chan, 'modalresp'))) return
    const req = readFileSync(p, 'utf8')
    if (!req) return
    this.modals.push(req)
    writeFileSync(join(this.chan, 'modalresp.tmp'), req.includes('"confirm"') ? 'no' : '')
    renameSync(join(this.chan, 'modalresp.tmp'), join(this.chan, 'modalresp'))
  }

  /** 执行一段 TJS 函数体，返回其 return 值的字符串形式。 */
  async tjs(body: string, timeout = 30000): Promise<string> {
    const out = join(this.chan, 'result.txt')
    const id = `#${++this.seq}`
    const j = await this.raw(
      `(function(r) { var a = ['${id}', (string)r]; a.save('${tjsPath(out)}'); return 0; })((function() {\n${body}\n})())`,
      timeout,
    )
    if (!j.ok) throw new Error(`TJS 出错：${j.error}`)
    const [head, ...rest] = readFileSync(out).subarray(2).toString('utf16le').split(/\r?\n/)
    if (head !== id) throw new Error(`结果编号不符：${head} / ${id}`)
    return rest.join('\n').replace(/\n$/, '')
  }

  async until(what: string, expr: string, timeout = 20000): Promise<number> {
    const t = performance.now()
    let checked = 0
    while (performance.now() - t < timeout) {
      if (performance.now() - checked > 500) {
        checked = performance.now()
        const bad = this.errors()
        if (bad.length) throw new Error(`${what}：引擎报错 ${bad.at(-1)}`)
      }
      try {
        if (['1', 'true'].includes(await this.tjs(`return (${expr}) ? 1 : 0;`))) return performance.now() - t
      } catch (e) {
        if (!this.alive) throw e
      }
      await sleep(15)
    }
    throw new Error(`等不到：${what}`)
  }

  async shot(file: string) {
    rmSync(file, { force: true })
    await this.tjs(`Agent.captureScreen('${tjsPath(file)}'); return 1;`)
    // 引擎在后台写文件，等到大小不再变化
    for (let i = 0, last = -1; i < 100; i++) {
      await sleep(60)
      const size = existsSync(file) ? statSync(file).size : -1
      if (size > 1000 && size === last) return
      last = size
    }
    throw new Error('截图没有生成')
  }

  /** 引擎日志里未被脚本接住的错误。 */
  errors(): string[] {
    let text = readFileSync(this.log, 'utf8')
    const con = join(this.save, 'krkr.console.log')
    if (existsSync(con)) text += readFileSync(con).toString('utf16le')
    return text.split(/\r?\n/).filter((l) => /Script exception raised|スクリプトで例外が発生しました|触发脚本异常|script exception :|! trace :/.test(l))
  }

  async stop() {
    if (!this.alive) return
    this.proc.kill()
    for (let i = 0; i < 100 && this.alive; i++) await sleep(20)
  }
}
