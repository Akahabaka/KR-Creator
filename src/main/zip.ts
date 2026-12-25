// 够用的 ZIP 读写：文件名按 UTF-8 记，中文名在各种解压软件里都不会乱。
import { closeSync, openSync, readdirSync, readFileSync, statSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'

export function readZipEntry(zip: Buffer, name: string): Buffer | null {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  if (end < 0) return null
  let at = zip.readUInt32LE(end + 16)
  for (let n = zip.readUInt16LE(end + 10); n > 0 && zip.readUInt32LE(at) === 0x02014b50; n--) {
    const [size, nameLen, extra, comment] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32)]
    if (zip.toString('utf8', at + 46, at + 46 + nameLen) === name) {
      const local = zip.readUInt32LE(at + 42)
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const body = zip.subarray(start, start + size)
      return zip.readUInt16LE(at + 10) === 0 ? Buffer.from(body) : inflateRawSync(body, { maxOutputLength: 200e6 })
    }
    at += 46 + nameLen + extra + comment
  }
  return null
}

/** 把整个文件夹打成 zip；rootName 是包里最外层的文件夹名，空着就不套这一层。装不下（单个文件 2 GB、总共 4 GB）返回 false，什么也不写。 */
export function zipFolder(folder: string, rootName: string, out: string): boolean {
  const files: string[] = []
  const walk = (rel: string) => {
    for (const e of readdirSync(join(folder, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) walk(r)
      else files.push(r)
    }
  }
  walk('')
  const sizes = files.map((f) => statSync(join(folder, f)).size)
  if (sizes.some((n) => n >= 2 ** 31 - 1) || sizes.reduce((a, b) => a + b, 0) > 4e9) return false
  const now = new Date()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const fd = openSync(out, 'w')
  try {
    let at = 0
    const put = (b: Buffer) => {
      writeSync(fd, b)
      at += b.length
    }
    const central: Buffer[] = []
    for (const f of files) {
      const raw = readFileSync(join(folder, f))
      const packed = /\.(xp3|png|ogg|opus)$/i.test(f) ? raw : deflateRawSync(raw)
      const store = packed === raw || packed.length >= raw.length
      const body = store ? raw : packed
      const name = Buffer.from(rootName ? `${rootName}/${f}` : f, 'utf8')
      const head = Buffer.alloc(26)
      head.writeUInt16LE(20, 0)
      head.writeUInt16LE(0x0800, 2)
      head.writeUInt16LE(store ? 0 : 8, 4)
      head.writeUInt16LE(time, 6)
      head.writeUInt16LE(date, 8)
      head.writeUInt32LE(crc32(raw), 10)
      head.writeUInt32LE(body.length, 14)
      head.writeUInt32LE(raw.length, 18)
      head.writeUInt16LE(name.length, 22)
      const dir = Buffer.alloc(46)
      dir.writeUInt32LE(0x02014b50, 0)
      dir.writeUInt16LE(20, 4)
      head.copy(dir, 6)
      dir.writeUInt32LE(at, 42)
      central.push(dir, name)
      put(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), head, name]))
      put(body)
    }
    const start = at
    put(Buffer.concat(central))
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(files.length, 8)
    end.writeUInt16LE(files.length, 10)
    end.writeUInt32LE(at - start, 12)
    end.writeUInt32LE(start, 16)
    put(end)
  } finally {
    closeSync(fd)
  }
  return true
}
