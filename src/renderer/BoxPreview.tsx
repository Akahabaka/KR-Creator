// 对话框在游戏里的样子：位置、大小和字的排法都照引擎的来。放它的容器要是 16:9，并设 container-type: inline-size。
import { layout } from '../core/box.ts'
import type { ThemeSettings } from '../core/project.ts'
import { img } from './ui.tsx'

export const cq = (px: number) => `${(px / 1920) * 100}cqw`

/** speaker 为 null 是旁白。 */
export function BoxPreview({ theme, full, stamp, speaker, lines }: { theme: ThemeSettings; full: boolean; stamp: number; speaker: string | null; lines: string[] }) {
  const lay = layout(theme.id)
  const box = full ? lay.full : lay.bottom
  const line = theme.fontSize + (theme.id === 'plain' ? 14 : 5)
  const inline = full || lay.nameInText
  return (
    <div className={`look-window${theme.id === 'plain' ? ' thin' : ''}`} style={{ left: cq(box.left), top: cq(box.top), width: cq(box.width), height: cq(box.height) }}>
      <img src={img(`data/image/messagewindow${full ? '_full' : ''}.png`, 960, stamp)} alt={full ? '铺满全屏的对话框' : '画面下方的对话框'} />
      {!inline && speaker !== null && (
        <div className="look-name" style={{ left: cq(36), top: cq(-30), width: cq(300), height: cq(64) }}>
          <img src={img('data/image/namebox.png', 480, stamp)} alt="" />
          <span style={{ fontSize: cq(theme.fontSize) }}>{speaker}</span>
        </div>
      )}
      <p style={{ left: cq(theme.showFace ? 320 : 48), top: cq(Number(box.margint)), fontSize: cq(theme.fontSize), lineHeight: cq(line) }}>
        {(inline && speaker !== null ? [`【${speaker}】`, ...lines] : lines).map((x, i) => (
          <span key={i}>{x}</span>
        ))}
      </p>
    </div>
  )
}
