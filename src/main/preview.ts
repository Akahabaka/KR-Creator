// 管着预览窗口：需要时启动，设定变了就重启，随时报告播到哪一句。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Events, Playing } from '../core/api.ts'
import type { PlayRequest } from '../core/preview.ts'
import { Engine } from './engine.ts'
import { writeSafe } from './project.ts'

type Box = { x: number; y: number; width: number; height: number }
type Send = <K extends keyof Events>(name: K, data: Events[K]) => void

const POLL = 200

export class Preview {
  onTop = false
  /** 引擎配置变了，下次播放前要重启。 */
  stale = false
  /** 图片变了，下次播放前要清掉引擎里的缓存。 */
  imagesChanged = false
  private eng: Engine | null = null
  private turn = 0
  private timer: NodeJS.Timeout | null = null
  private last = ''
  private exe: string
  private boundsFile: string
  private place: () => Box
  private send: Send
  private mute: boolean

  constructor(o: { exe: string; boundsFile: string; place: () => Box; send: Send; mute: boolean }) {
    this.exe = o.exe
    this.boundsFile = o.boundsFile
    this.place = o.place
    this.send = o.send
    this.mute = o.mute
  }

  /** 连着点几句时只播最后点的那句。 */
  async play(dir: string, req: PlayRequest | { files: Record<string, string>; title: true }) {
    const turn = ++this.turn
    if (this.eng && (!this.eng.alive || this.stale)) await this.stop(turn)
    if (turn !== this.turn) return
    if (!this.eng) {
      this.stale = false
      this.send('preview', { state: 'starting' })
      const eng = new Engine({ exe: this.exe, data: join(dir, 'data'), work: join(dir, '.krc/preview'), mute: this.mute, bounds: this.bounds() })
      this.eng = eng
      eng.onExit = (code, expected) => {
        if (this.eng !== eng) return
        this.drop()
        this.send('preview', expected || code === 0 ? { state: 'off' } : { state: 'off', error: '预览窗口意外关闭了' })
      }
      this.write(eng, req.files)
      try {
        await eng.ready()
      } catch (e) {
        if (this.eng === eng) {
          await this.stop()
          this.send('preview', { state: 'off', error: e instanceof Error ? e.message : String(e) })
        }
        return
      }
      if (this.onTop) await eng.tjs('kag.stayOnTop = true; return 0;').catch(() => {})
      this.send('preview', { state: 'on' })
      this.watch(eng)
    }
    if (turn !== this.turn || !this.eng) return
    const eng = this.eng
    this.write(eng, req.files)
    if (this.imagesChanged) {
      this.imagesChanged = false
      await eng.tjs('System.clearGraphicCache(); return 0;').catch(() => {})
    }
    eng.errors()
    if ('title' in req) await eng.tjs('krcTitle(); return 0;')
    else await eng.play(req.file, req.scene, req.index)
  }

  private write(eng: Engine, files: Record<string, string>) {
    for (const [f, text] of Object.entries(files)) {
      const at = join(eng.previewDir, f)
      const next = '\ufeff' + text
      if (!existsSync(at) || readFileSync(at, 'utf8') !== next) writeFileSync(at, next)
    }
  }

  private watch(eng: Engine) {
    let n = 0
    const tick = async () => {
      if (this.eng !== eng || !eng.alive) return
      try {
        const w = await eng.where()
        const at: Playing | null = w ? { file: w.file, scene: w.scene, index: w.index } : null
        const key = JSON.stringify(at)
        if (key !== this.last) this.send('playing', at)
        this.last = key
        for (const e of eng.errors()) this.send('engineError', e)
        if (++n % 15 === 0) this.remember(await eng.tjs('return kag.left + "," + kag.top + "," + kag.innerWidth + "," + kag.innerHeight + "," + kag.fullScreened;'))
      } catch {
        // 引擎忙或刚关掉，下一轮再问
      }
      if (this.eng === eng) this.timer = setTimeout(tick, POLL)
    }
    void tick()
  }

  private remember(s: string) {
    const [x, y, width, height, full] = s.split(',').map(Number)
    if (full || ![x, y, width, height].every(Number.isFinite) || width < 200 || x < -30000) return
    writeSafe(this.boundsFile, JSON.stringify({ x, y, width, height }))
  }
  private bounds(): Box {
    try {
      const b = JSON.parse(readFileSync(this.boundsFile, 'utf8')) as Box
      if ([b.x, b.y, b.width, b.height].every(Number.isFinite)) return b
    } catch {
      // 第一次打开，用默认位置
    }
    return this.place()
  }

  async setOnTop(on: boolean) {
    this.onTop = on
    await this.eng?.tjs(`kag.stayOnTop = ${on}; return 0;`).catch(() => {})
  }

  private drop() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.eng = null
    this.last = ''
    this.send('playing', null)
  }

  async stop(turn = ++this.turn) {
    const eng = this.eng
    if (!eng) return
    this.drop()
    await eng.stop()
    if (turn === this.turn) this.send('preview', { state: 'off' })
  }
}
