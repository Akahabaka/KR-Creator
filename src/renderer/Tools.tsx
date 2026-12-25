// 体检、导出、导入稿子三个对话框。
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ExportResult, SourceResult } from '../core/api.ts'
import type { Issue } from '../core/check.ts'
import { addDraft, getScene } from '../core/edit.ts'
import { applySpeakers, draftOf } from '../core/import-text.ts'
import { nameProblem } from '../core/names.ts'
import { addCharacter, takenNames } from '../core/project.ts'
import { Icon } from './icons.tsx'
import { importImage } from './Panels.tsx'
import { joined } from './script/insert.ts'
import { attempt, call, change, editProject, flush, goTo, locked, safeToRun, toast, useIssues, useStore } from './store.ts'
import { Button, CommitInput, Dialog, DropZone, Empty, Field, Segments } from './ui.tsx'

const close = () => useStore.setState({ dialog: null })
const LEVEL = { error: '会出错', warn: '建议看看', todo: '还没补的素材' } as const

function Issues({ list }: { list: Issue[] }) {
  const docs = useStore((s) => s.docs)
  return (
    <div className="issues">
      {(['error', 'warn', 'todo'] as const).map((level) => {
        const some = list.filter((i) => i.level === level)
        return some.length ? (
          <section key={level} className={level}>
            <h3>
              {LEVEL[level]} <span>{some.length}</span>
            </h3>
            {some.map((i, n) => (
              <button key={n} type="button" onClick={() => (i.scene ? goTo(i.scene, i.block) : useStore.setState({ page: i.panel ?? 'graph', dialog: null, focus: i.item ?? '' }))}>
                <span>{i.text}</span>
                <em>{i.scene ? getScene(docs, i.scene)?.title : i.panel === 'roles' ? '角色' : '素材'}</em>
                <Icon name="right" size={14} />
              </button>
            ))}
          </section>
        ) : null
      })}
    </div>
  )
}

export function CheckDialog() {
  const list = useIssues()
  return (
    <Dialog title="体检" onClose={close} wide>
      {list.length ? <Issues list={list} /> : <Empty icon="shield" title="没有发现问题">每条路线都走得通，素材也齐了。</Empty>}
    </Dialog>
  )
}

const size = (n: number) => `${(n / 1048576).toFixed(0)} MB`
type Kind = 'game' | 'source'
export function ExportDialog() {
  const [kind, setKind] = useState<Kind>('game')
  const [busy, setBusy] = useState(false)
  const tabs = <Segments<Kind> value={kind} options={[{ value: 'game', label: '游戏，给玩家玩' }, { value: 'source', label: '源码，在 IDE 里写' }]} onChange={(k) => !busy && setKind(k)} />
  return kind === 'game' ? <ExportGame tabs={tabs} busy={busy} setBusy={setBusy} /> : <ExportSource tabs={tabs} busy={busy} setBusy={setBusy} />
}
interface ExportProps {
  tabs: ReactNode
  busy: boolean
  setBusy: (v: boolean) => void
}

function ExportSource({ tabs, busy, setBusy }: ExportProps) {
  const stage = useStore((s) => s.exporting)
  const [done, setDone] = useState<SourceResult | null>(null)
  const [why, setWhy] = useState('')
  const run = async () => {
    setBusy(true)
    setWhy('')
    try {
      await flush()
      setDone(await call('exportSource', useStore.getState().project))
    } catch (e) {
      setWhy(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  return (
    <Dialog
      title="导出"
      onClose={() => !busy && close()}
      wide
      keep
      footer={
        done ? (
          <>
            <Button tone={done.code ? 'plain' : 'main'} icon="folder" onClick={() => void attempt(() => call('reveal', done.folder))}>打开所在文件夹</Button>
            {done.code && <Button tone="main" icon="code" onClick={() => void attempt(() => call('openInCode', done.folder))}>用 VS Code 打开</Button>}
          </>
        ) : (
          <>
            <span className="grow muted">{busy ? `${stage || '正在准备'}…` : '放在作品文件夹的“导出”里，约 120 MB。'}</span>
            <Button tone="main" icon="export" disabled={busy} onClick={() => void run()}>{busy ? '正在导出' : '导出源码'}</Button>
          </>
        )
      }
    >
      {done ? (
        <Empty icon="check" title="源码导出好了">
          文件夹叫“{done.folder.split(/[\\/]/).pop()}”。用编辑器打开它，先看里面的 README.md。
        </Empty>
      ) : (
        <div className="export">
          {tabs}
          <p>得到一个完整的工程文件夹：剧本、脚本、素材、引擎和打包工具都在里面。用 VS Code 打开就能改，按 Ctrl+Shift+B 运行，不需要 KR Creator。</p>
          <ul className="bullets">
            <li>剧本有颜色，输入角色名或“背景”“选项”会提示写法，写错的行会列出来</li>
            <li>附一份语法手册，列着这部作品的角色、表情和背景</li>
            <li>双击“运行游戏”“打包”两个文件也行，用别的编辑器一样能写</li>
          </ul>
          <p className="notice">导出的是一份副本，在那边改的内容不会跑回这里。想接着用 KR Creator 写那一份，就在起始页打开那个文件夹。</p>
          {why && <p className="notice bad">{why}</p>}
        </div>
      )}
    </Dialog>
  )
}

function ExportGame({ tabs, busy, setBusy }: ExportProps) {
  const project = useStore((s) => s.project)
  const stage = useStore((s) => s.exporting)
  const issues = useIssues()
  const [done, setDone] = useState<ExportResult | null>(null)
  const [why, setWhy] = useState('')
  const errors = issues.filter((i) => i.level === 'error')
  const lost = issues.filter((i) => i.lost)
  const art = issues.filter((i) => i.level === 'todo')
  const run = async () => {
    if (!(await safeToRun())) return
    setBusy(true)
    setWhy('')
    setDone(null)
    try {
      await flush()
      setDone(await call('exportGame', useStore.getState().project))
    } catch (e) {
      setWhy(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  return (
    <Dialog
      title="导出"
      onClose={() => !busy && close()}
      wide
      keep
      footer={
        done ? (
          <>
            <Button onClick={() => void run()}>再导出一次</Button>
            <Button tone="main" icon="folder" onClick={() => void attempt(() => call('reveal', done.zip || done.folder))}>打开所在文件夹</Button>
          </>
        ) : (
          <>
            <span className="grow muted">{busy ? `${stage || '正在准备'}…` : '导出的游戏放在作品文件夹的“导出”里。'}</span>
            <Button tone="main" icon="export" disabled={busy} onClick={() => void run()}>{busy ? '正在导出' : errors.length ? '仍然导出' : '导出游戏'}</Button>
          </>
        )
      }
    >
      {done ? (
        <Empty icon="check" title="导出好了">
          {done.zip ? `压缩包 ${size(done.bytes)}，发给别人解压就能玩。` : '游戏太大，没法打成一个压缩包。把整个游戏文件夹发给别人，或者用 7-Zip 压缩。'}{done.checked ? '已经试着打开过一次，能正常启动。' : '建议先自己解压玩一遍。'}
          {errors.length > 0 && <p className="notice bad">还有 {errors.length} 处会让游戏出错没有改，玩家玩到那里会出问题。改好后再导出一次吧。</p>}
          {!errors.length && art.length > 0 && <p className="notice">里面还有占位图，玩家会直接看到。</p>}
        </Empty>
      ) : (
        <div className="export">
          {tabs}
          <div className="export-form">
            <Field label="作品名"><CommitInput value={project.title} problem={(v) => (v ? '' : '作品名不能为空')} onCommit={(title) => editProject((p) => ({ ...p, title }))} /></Field>
            <Field label="作者"><CommitInput value={project.author} placeholder="会写进版权信息" onCommit={(author) => editProject((p) => ({ ...p, author }))} /></Field>
            <Field label="版本"><CommitInput value={project.version} problem={(v) => (/^\d+(\.\d+){0,3}$/.test(v) ? '' : '写成 1.0 或 0.1.2 这样的数字')} onCommit={(version) => editProject((p) => ({ ...p, version }))} /></Field>
            <Field label="图标" hint="方形图片，不选就用作品名的第一个字。">
              <span className="row">
                <Button small icon="image" onClick={() => void importImage({ kind: 'icon' })}>{project.icon ? '换一张' : '选图片'}</Button>
                {project.icon && <Button small tone="quiet" onClick={() => editProject((p) => ({ ...p, icon: undefined }))}>用回默认的</Button>}
              </span>
            </Field>
          </div>
          {why && <p className="notice bad">{why}</p>}
          {errors.length > 0 && (
            <>
              <p className="notice bad">有 {errors.length} 处会让游戏出错，最好先改好。</p>
              <Issues list={errors} />
            </>
          )}
          {lost.length > 0 && (
            <>
              <p className="notice">有 {lost.length} 场还没接进故事，玩家玩不到。点开那一场，在上方就能接上。</p>
              <Issues list={lost} />
            </>
          )}
          {art.length > 0 && (
            <>
              <p className="notice">还有占位图，玩家会直接看到。自己先试玩没关系，正式发布前记得换上。</p>
              <Issues list={art} />
            </>
          )}
        </div>
      )}
    </Dialog>
  )
}

const SAMPLE = '第一场 放学后\n栞：你还没回去吗？\n风吹起了窗帘。\n\n第二场 天台\n……'
export function ImportDialog() {
  const project = useStore((s) => s.project)
  const [text, setText] = useState('')
  const [off, setOff] = useState<Set<string>>(new Set())
  const draft = useMemo(() => draftOf(text), [text])
  const known = new Set(project.characters.map((c) => c.name))
  useEffect(() => {
    // 只出现一次的多半不是人名，先不勾
    setOff(new Set(draft.speakers.filter((s) => s.count < 2 && !known.has(s.name) && draft.speakers.length > 1).map((s) => s.name)))
  }, [draft])
  const keep = draft.speakers.filter((s) => !off.has(s.name)).map((s) => s.name)
  const scenes = applySpeakers(draft, new Set(keep))
  const read = async (source?: string) => {
    const got = await attempt(() => call('readDraft', ...(source ? [source] : [])))
    if (got) setText(got.text)
  }
  const run = () => {
    if (locked()) return
    let first = useStore.getState().at
    change((s) => {
      let p = s.project
      // 名字能用的登记成角色；不能用的（比如带标点）只当台词里的名字
      for (const n of keep) if (!nameProblem(n, takenNames(p))) p = addCharacter(p, n)[0]
      const [docs, ref] = addDraft(s.docs, s.at.file, scenes)
      first = ref
      // 出现了好几次、作者还是没勾的，就是不当人名
      const no = draft.speakers.filter((x) => off.has(x.name) && x.count > 1).map((x) => x.name)
      if (no.length) p = { ...p, notNames: [...new Set([...(p.notNames ?? []), ...no])] }
      return { project: p, docs: joined(p, docs, ref) }
    })
    goTo(first)
    toast(`导入了 ${scenes.length} 场、${scenes.reduce((n, s) => n + s.lines.length, 0)} 句`)
  }
  return (
    <Dialog
      title="导入写好的稿子"
      onClose={close}
      wide
      keep
      footer={
        <>
          <span className="grow muted">{text.trim() ? `会新建 ${scenes.length} 场，共 ${scenes.reduce((n, s) => n + s.lines.length, 0)} 句` : ''}</span>
          <Button tone="main" disabled={!scenes.length} onClick={run}>导入</Button>
        </>
      }
    >
      <DropZone className="import" onFiles={([f]) => void read(f)}>
        <div className="import-text">
          <div className="row">
            <Button small icon="folder" onClick={() => void read()}>打开 TXT 或 Word</Button>
            <span className="muted">或者直接粘贴，也可以把文件拖进来</span>
          </div>
          <textarea value={text} placeholder={SAMPLE} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="import-side">
          <h3>谁在说话</h3>
          {draft.speakers.length ? (
            <div className="speakers">
              {draft.speakers.map((s) => (
                <label key={s.name} className="tick">
                  <input type="checkbox" checked={!off.has(s.name)} onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(s.name); else n.add(s.name); return n })} />
                  {s.name}
                  <em>{s.count} 句{known.has(s.name) ? '' : '，新角色'}</em>
                </label>
              ))}
            </div>
          ) : (
            <p className="muted">写成“栞：你好”就能认出说话人。</p>
          )}
          <h3>分成几场</h3>
          {scenes.length ? (
            <ol>
              {scenes.map((s, i) => (
                <li key={i}>
                  {s.title} <em>{s.lines.length} 句</em>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">以“第一场”“第二章”“# 标题”开头的行，或一行 ***，会分成新的场景。</p>
          )}
        </div>
      </DropZone>
    </Dialog>
  )
}
