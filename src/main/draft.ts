// 读入写好的稿子：TXT、Markdown 或 Word。
import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { readZipEntry } from './zip.ts'

export function readDraftFile(file: string): { name: string; text: string } {
  if (statSync(file).size > 50e6) throw new Error('文件太大了（超过 50 MB）')
  const buf = readFileSync(file)
  const ext = extname(file).toLowerCase()
  const name = basename(file, extname(file))
  if (ext === '.docx') {
    const xml = readZipEntry(buf, 'word/document.xml')?.toString('utf8')
    if (!xml) throw new Error('这个 Word 文件打不开')
    return { name, text: docxText(xml) }
  }
  if (ext === '.doc') throw new Error('旧版 .doc 读不了，请在 Word 里另存为 .docx')
  return { name, text: textOf(buf) }
}

export function docxText(xml: string): string {
  const un = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (_, n: string, d?: string, h?: string) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[n]))
  return [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g)]
    .map((p) => {
      const heading = /<w:pStyle w:val="(?:Heading|标题|[1-9]")/i.test(p[0])
      const text = [...p[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(br|cr)\b[^>]*\/>|<w:tab\/>/g)].map((m) => (m[2] ? '\n' : un(m[1] ?? ' '))).join('')
      return heading && text.trim() ? `# ${text.trim()}` : text
    })
    .join('\n')
}

/** 国内常见的 TXT 可能是 UTF-8、UTF-16 或 GBK。 */
export function textOf(buf: Uint8Array): string {
  const label = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : ''
  if (label) return new TextDecoder(label).decode(buf)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('gb18030').decode(buf)
  }
}
