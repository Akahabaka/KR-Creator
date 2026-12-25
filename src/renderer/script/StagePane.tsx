// 稿纸旁边的小画面：光标停在哪一句，就画出那时玩家看到的样子。只是示意，动态效果要播放才看得到。
import { useMemo } from 'react'
import { getScene } from '../../core/edit.ts'
import type { SceneRef } from '../../core/graph.ts'
import { partsText } from '../../core/ks.ts'
import { DISTANCES, POSITIONS } from '../../core/names.ts'
import { backdrop, faceCode, type Project } from '../../core/project.ts'
import { blockRank, entrance, lateStaging, liftStaging, stageAt, type Stage } from '../../core/stage.ts'
import { BoxPreview, cq } from '../BoxPreview.tsx'
import { editDocs, goTo, playFrom, useStore } from '../store.ts'
import { Button, img } from '../ui.tsx'
import { entryById, insertEntry, insertSource, onPaper } from './insert.ts'

/** 位置和远近照引擎里登记的算；三档远近在引擎里分别缩放成 0.6、1、1.5 倍。 */
const num = (list: { name: string; tjs: string }[]) => Object.fromEntries(list.map((x) => [x.name, Number(/int (-?\d+)/.exec(x.tjs)![1])]))
const X = num(POSITIONS)
const ZOOM = Object.fromEntries(Object.entries(num(DISTANCES)).map(([k, level]) => [k, [0.6, 1, 1.5][level]]))

/** 刚加的背景和角色，图要等存盘时才画好：没有就先空着，画好后 stamp 会变，再取一次。 */
function Pic({ rel, width, alt, ...rest }: { rel: string; width: number; alt: string; className: string; style?: React.CSSProperties }) {
  const stamp = useStore((s) => s.stamp)
  return <img key={stamp} src={img(rel, width, stamp)} alt={alt} onError={(e) => (e.currentTarget.style.visibility = 'hidden')} {...rest} />
}

export function StageView({ project: p, stage, speaker, text }: { project: Project; stage: Stage; speaker: string | null; text: string | null }) {
  const stamp = useStore((s) => s.stamp)
  const bg = p.backgrounds.find((b) => b.id === stage.background?.id)
  const back = bg && backdrop(bg, stage.background?.time)
  return (
    <div className="stage-view">
      {stage.picture !== null ? (
        <Pic className="back" rel={`data/evimage/${stage.picture}.png`} width={960} alt={stage.picture} />
      ) : (
        <>
          {back && <Pic className="back" rel={`data/bgimage/${back.file}.png`} width={960} alt={bg.name} />}
          {back?.tint && <i className={back.tint} />}
          {stage.actors
            .toSorted((a, b) => (ZOOM[a.distance] ?? 1) - (ZOOM[b.distance] ?? 1))
            .map((a) => {
              const c = p.characters.find((x) => x.id === a.id)
              const z = ZOOM[a.distance] ?? 1
              return c && <Pic key={a.id} className="actor" rel={`data/fgimage/${c.id}_0_${faceCode(c, a.face)}.png`} width={600} alt={a.name} style={{ width: cq(1200 * z), left: cq(960 + (X[a.position] ?? 0) * z - 600 * z), top: cq(540 + 1260 * z - 1620 * z) }} />
            })}
        </>
      )}
      {/* 照真实比例缩小就看不清字了，所以字放大一些 */}
      {text !== null && <BoxPreview theme={{ ...p.theme, fontSize: Math.max(p.theme.fontSize, 60) }} full={stage.full} stamp={stamp} speaker={speaker} lines={[text]} />}
    </div>
  )
}

const list = (names: string[]) => [...new Set(names)].map((n) => `“${n}”`).join('、')

export function StagePane({ at, readonly }: { at: SceneRef; readonly: boolean }) {
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  const cursor = useStore((s) => s.cursor)
  const blocks = getScene(docs, at)!.blocks
  const stage = useMemo(() => stageAt(project, docs, at, cursor), [project, docs, at, cursor])
  const block = blocks[cursor]
  const line = block?.type === 'line' ? block : null
  const speaker = line ? (line.display ?? line.speaker) : null
  const dark = !stage.background && stage.picture === null
  const who = line?.speaker && stage.picture === null ? project.characters.find((c) => c.name === line.speaker) : undefined
  const away = who && !stage.actors.some((a) => a.id === who.id) ? who : undefined
  const late = line ? lateStaging(blocks, cursor, project).flatMap((b) => (b.type === 'tags' ? b.tags.map((t) => (t.name === 'ev' ? 'CG' : t.name)) : [])) : []
  const helps = late.some((n) => n === 'CG' || n === away?.name || (dark && project.backgrounds.some((b) => b.name === n)))

  // 提上来以后光标跟着那一句走
  const lift = () => {
    const n = lateStaging(blocks, cursor, project).length
    editDocs((d) => liftStaging(d, at, cursor, project))
    goTo(at, cursor + n)
  }

  // 选项之后的句子玩家看不到
  const dead = !!line && blocks.slice(0, cursor).some((b) => b.type === 'choice')
  const todo = !readonly && (dead || (!!line && helps) || (dark && blocks.some((b) => b.type === 'line')) || !!away)

  return (
    <aside className={`stage-pane${todo ? ' todo' : ''}`} aria-label="这一句的画面">
      <header>
        <h3>{line ? '说这一句时的画面' : '演到这里的画面'}</h3>
        <Button small icon="play" tone="quiet" title="在游戏窗口里从这里播放" onClick={() => void playFrom(at, cursor)}>从这里播放</Button>
      </header>
      <StageView project={project} stage={stage} speaker={speaker} text={line ? partsText(line.parts) : null} />
      {!readonly && (
        <div className="stage-tip" onMouseDown={(e) => e.preventDefault()}>
          {dead ? (
            <p>玩家选完就离开这一场了，看不到这一句。想让玩家看到，就把它挪到选项前面，或写进选项去的那一场。</p>
          ) : line && helps ? (
            <>
              <p>{list(late)}排在这一句后面，玩家看完这句才会出现。</p>
              <Button small tone="main" onClick={lift}>提到这一句前面</Button>
            </>
          ) : dark ? (
            <>
              <p>还没有背景，玩家看到的是一片黑。</p>
              <Button small icon="image" onClick={() => onPaper(cursor, () => void insertEntry(entryById('bg')))}>放背景</Button>
            </>
          ) : away ? (
            <>
              <p>{away.name}在说话，但人还没上场。</p>
              <Button small icon="role" onClick={() => onPaper(cursor, () => insertSource(entrance(stage, away)))}>让{away.name}上场</Button>
            </>
          ) : (
            <p className="muted">{blocks.slice(0, cursor + 1).some((b) => [0, 1].includes(blockRank(b, project))) ? '排在这一句上面的都已经演过了，所以会出现在画面里' : '画面还是上一场留下的样子'}</p>
          )}
        </div>
      )}
    </aside>
  )
}
