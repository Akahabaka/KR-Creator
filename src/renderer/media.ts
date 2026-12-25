// 借浏览器内核转换素材格式。主进程用 executeJavaScript 调用这里的函数。
import { oggOpus } from '../core/ogg.ts'

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))

const media = {
  /** 任意图片转成 PNG；打不开返回 null。 */
  async image(base64: string): Promise<Uint8Array | null> {
    try {
      const bmp = await createImageBitmap(new Blob([bytesOf(base64)]))
      const canvas = new OffscreenCanvas(bmp.width, bmp.height)
      canvas.getContext('2d')!.drawImage(bmp, 0, 0)
      return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
    } catch {
      return null
    }
  },
  /** MP3、M4A、FLAC 等转成 OPUS；打不开返回 null。 */
  async audio(base64: string): Promise<Uint8Array | null> {
    try {
      const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytesOf(base64).buffer)
      const channels = Math.min(2, buf.numberOfChannels)
      const packets: Uint8Array[] = []
      let preSkip = 312
      let failed: Error | null = null
      const enc = new AudioEncoder({
        output: (chunk, meta) => {
          const d = meta?.decoderConfig?.description
          if (d) {
            const head = ArrayBuffer.isView(d) ? new DataView(d.buffer, d.byteOffset, d.byteLength) : new DataView(d)
            if (head.byteLength >= 12) preSkip = head.getUint16(10, true)
          }
          const p = new Uint8Array(chunk.byteLength)
          chunk.copyTo(p)
          packets.push(p)
        },
        error: (e) => (failed = e),
      })
      enc.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: channels * 80000, opus: { frameDuration: 20000 } })
      const total = buf.length
      const STEP = 48000
      // 末尾多喂一点静音，把编码器里压着的最后几毫秒推出来
      for (let at = 0; at < total + 960; at += STEP) {
        const n = Math.min(STEP, Math.ceil((total + 960 - at) / 960) * 960)
        const data = new Float32Array(n * channels)
        for (let c = 0; c < channels; c++) data.set(buf.getChannelData(c).subarray(at, Math.min(total, at + n)), c * n)
        enc.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((at / 48000) * 1e6), data }))
        if (enc.encodeQueueSize > 20) await new Promise((r) => setTimeout(r))
      }
      await enc.flush()
      enc.close()
      if (failed) throw failed
      return oggOpus(packets, channels, total, preSkip)
    } catch {
      return null
    }
  },
}
export type Media = typeof media
Object.assign(globalThis, { krcMedia: media })
