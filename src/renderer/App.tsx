import { useEffect, useRef, useState } from 'react'
import type { Recent } from '../core/api.ts'
import { KeysDialog, Palette, textMenu } from './Commands.tsx'
import { hint, NAV, onKey, onWheel, keyOf, tip, toggleAdvanced, toggleDark } from './commands.ts'
import { AskHost } from './dialogs.tsx'
import { FindBar } from './Find.tsx'
import { Graph } from './Graph.tsx'
import { Icon } from './icons.tsx'
import { Assets, Look, Roles, Values } from './Panels.tsx'
import { chapterMenu, newChapter, newScene, sceneMenu } from './scenes.ts'
import { ScriptPage } from './script/ScriptPage.tsx'
import { Advanced } from './Source.tsx'
import { answerConflict, call, closeWork, dismiss, editProject, enter, fail, flush, goTo, openFolder, playFrom, playTitle, redo, reveal, setOnTop, stopPreview, toast, undo, useIssues, useStore, type Page } from './store.ts'
import { CheckDialog, ExportDialog, ImportDialog } from './Tools.tsx'
import { Button, CommitInput, Dialog, MenuHost, showMenu } from './ui.tsx'

export function App() {
  const open = useStore((s) => !!s.dir)
  const dark = useStore((s) => s.dark)
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    void call('setLook', localStorage.getItem('dark') === null ? 'system' : dark ? 'dark' : 'light')
  }, [dark])
  const dialog = useStore((s) => s.dialog)
  useEffect(() => {
    addEventListener('keydown', onKey, true)
    addEventListener('wheel', onWheel, { passive: false, capture: true })
    // 界面上没有自己的菜单的地方：输入框给剪切粘贴，选中的文字给复制
    addEventListener('contextmenu', textMenu)
    return () => {
      removeEventListener('keydown', onKey, true)
      removeEventListener('wheel', onWheel, true)
      removeEventListener('contextmenu', textMenu)
    }
  }, [])
  return (
    <>
      {open ? <Studio /> : <Home />}
      {dialog === 'keys' && <KeysDialog />}
      <AskHost />
      <MenuHost />
      <Toasts />
    </>
  )
}

function Toasts() {
  const list = useStore((s) => s.toasts)
  return (
    <div className="toasts" role="status">
      {list.map((t) => (
        <div key={t.id} className={t.tone}>
          <span>{t.text}</span>
          {t.action && <Button small onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</Button>}
          <Button small tone="quiet" icon="close" title="知道了" onClick={() => dismiss(t.id)} />
        </div>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ 起始页

function Home() {
  const busy = useStore((s) => s.opening)
  const name = useRef<HTMLInputElement>(null)
  const [recent, setRecent] = useState<Recent[]>([])
  const [parent, setParent] = useState('')
  const [title, setTitle] = useState('')
  const [version, setVersion] = useState('')
  useEffect(() => {
    void call('version').then(setVersion)
    void call('recent').then(setRecent)
    void call('defaultParent').then(setParent)
    void call('recover').then(async (d) => {
      if (!d) return
      await enter(d, () => call('open', d))
      toast('界面刚才出错，已经重新打开。最后一两秒写的字可能没存上，请看一眼', 'info')
    })
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keyOf(e) !== 'Ctrl+N' || document.querySelector('dialog[open]')) return
      e.preventDefault()
      name.current?.focus()
      name.current?.select()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const open = (dir: string) => void enter(dir, () => call('open', dir))
  const create = () => title.trim() && !busy && void enter('create', () => call('create', parent, title))
  const forget = (dir: string) => void call('forget', dir).then(() => setRecent((l) => l.filter((x) => x.dir !== dir)))
  return (
    <div className="home">
      <section className="home-new">
        <h1>KR Creator</h1>
        <p>像写剧本一样写，做成 krkr 的 galgame。</p>
        <div className="home-form">
          <label className="field">
            <span className="field-label">新作品叫什么？</span>
            <input ref={name} value={title} autoFocus placeholder="比如：放学后的天台" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && create()} />
          </label>
          <button type="button" className="home-where" title="换个位置" onClick={() => void call('pickFolder', '作品放在哪里', parent).then((d) => d && setParent(d))}>
            <Icon name="folder" size={15} />
            <span>{parent}</span>
          </button>
          <Button tone="main" disabled={!title.trim() || !!busy} onClick={create}>{busy === 'create' ? '正在新建…' : '新建作品'}</Button>
        </div>
      </section>
      <section className="home-recent">
        <header>
          <h2>最近的作品</h2>
          <Button icon="folder" small title={tip('open')} onClick={() => void openFolder()}>打开作品文件夹</Button>
        </header>
        {recent.length ? (
          recent.map((r) => (
            <div
              key={r.dir}
              className="recent"
              onContextMenu={(e) => showMenu(e, [
                { label: '打开', icon: 'script', disabled: !!busy, run: () => open(r.dir) },
                { label: '在文件夹里显示', icon: 'folder', run: () => void reveal(r.dir) },
                null,
                { label: '从列表里去掉（不删除作品）', icon: 'close', run: () => forget(r.dir) },
              ])}
            >
              <button type="button" disabled={!!busy} onClick={() => open(r.dir)}>
                <strong>{r.title}</strong>
                <span>{busy === r.dir ? '正在打开…' : r.dir}</span>
                <time>{new Date(r.at).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })}</time>
              </button>
              <Button small tone="quiet" icon="close" title="从列表里去掉（不删除作品）" onClick={() => forget(r.dir)} />
            </div>
          ))
        ) : (
          <p className="muted">还没有作品。起个名字，从第一句话开始写。</p>
        )}
        <footer>
          {version && `版本 ${version}`} · 免费开源
          <button type="button" onClick={() => void call('openLicenses').catch(fail)}>许可说明</button>
          <button type="button" title={tip('keys')} onClick={() => useStore.setState({ dialog: 'keys' })}>快捷键</button>
        </footer>
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ 工作区

const PAGES: Record<Page, () => React.ReactNode> = { graph: Graph, script: ScriptPage, roles: Roles, assets: Assets, values: Values, look: Look }

function Studio() {
  const page = useStore((s) => s.page)
  const advanced = useStore((s) => s.advanced)
  const dialog = useStore((s) => s.dialog)
  const conflict = useStore((s) => s.conflict)
  const color = useStore((s) => s.project.characters)
  const find = useStore((s) => !!s.find)
  const View = PAGES[page]
  return (
    <div className="studio">
      {/* 每个角色的代表色，剧本里按名字上色 */}
      <style>{color.map((c) => `[data-who="${CSS.escape(c.name)}"]{--who:${/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#888888'}}`).join('')}</style>
      <TopBar />
      <Side />
      <View />
      {find && <FindBar />}
      {advanced && (page === 'script' || page === 'graph') && <Advanced />}
      {dialog === 'check' && <CheckDialog />}
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'import' && <ImportDialog />}
      {dialog === 'jump' && <Palette />}
      {conflict && (
        <Dialog
          title="剧本在别的程序里改过"
          footer={
            <>
              <Button onClick={() => answerConflict(true)}>用这里的</Button>
              <Button onClick={() => answerConflict(false)}>用外面的</Button>
            </>
          }
        >
          <p>{conflict} 在这个软件之外也被改动了，两边不一样，要留哪一边？选“用外面的”之后仍可以按 Ctrl+Z 回到这里的内容；选“用这里的”会盖掉外面的改动。</p>
        </Dialog>
      )}
    </div>
  )
}

const SAVING = { saved: '已保存', dirty: '有改动', saving: '正在保存', error: '没能保存' }
function TopBar() {
  const title = useStore((s) => s.project.title)
  const saving = useStore((s) => s.saving)
  const saveError = useStore((s) => s.saveError)
  const preview = useStore((s) => s.preview)
  const progress = useStore((s) => s.progress)
  const past = useStore((s) => s.past.length)
  const future = useStore((s) => s.future.length)
  const advanced = useStore((s) => s.advanced)
  const onTop = useStore((s) => s.onTop)
  const dark = useStore((s) => s.dark)
  const issues = useIssues()
  const bad = issues.filter((i) => i.level === 'error').length
  return (
    <header className="topbar">
      <Button icon="back" tone="quiet" title={tip('close')} onClick={() => void closeWork()} />
      <CommitInput className="work-title" value={title} problem={(v) => (v ? '' : '作品名不能为空')} onCommit={(v) => editProject((p) => ({ ...p, title: v }))} />
      {saving === 'error' && !progress ? (
        <button type="button" className="saving error" title={`原因：${saveError}。软件会隔一会儿再试，也可以点这里马上试`} onClick={() => void flush()}>没能保存，点这里重试</button>
      ) : (
        <span className={`saving ${saving}`}>{progress ? `${progress}…` : SAVING[saving]}</span>
      )}
      <Button icon="undo" tone="quiet" title="撤销（Ctrl+Z）" disabled={!past} onClick={undo} />
      <Button icon="redo" tone="quiet" title="重做（Ctrl+Y）" disabled={!future} onClick={redo} />
      <span className="grow" />
      <div className="play-group">
        <Button icon="play" tone="main" disabled={preview === 'starting'} title="从光标所在的句子播放（F5）" onClick={() => void playFrom(useStore.getState().at, useStore.getState().cursor)}>
          {preview === 'starting' ? '正在打开…' : '播放'}
        </Button>
        <Button title="从标题画面开始玩（Shift+F5）" disabled={preview === 'starting'} onClick={() => void playTitle()}>从头玩</Button>
        {preview === 'on' && <Button icon="pin" tone="quiet" active={onTop} title={onTop ? '预览窗口总在最前面，点击取消' : '让预览窗口总在最前面'} onClick={() => setOnTop(!onTop)} />}
        {preview !== 'off' && <Button icon="stop" tone="quiet" title="关掉预览" onClick={() => void stopPreview()} />}
      </div>
      <span className="grow" />
      <Button icon="import" tone="quiet" title={tip('import')} onClick={() => useStore.setState({ dialog: 'import' })}>导入稿子</Button>
      <Button icon="shield" tone="quiet" title="看看有没有漏掉的图、走不到的场景" onClick={() => useStore.setState({ dialog: 'check' })}>
        体检{bad > 0 && <em className="badge">{bad}</em>}
      </Button>
      <Button icon="export" tone="quiet" title={tip('export')} onClick={() => useStore.setState({ dialog: 'export' })}>导出</Button>
      <Button icon="code" tone="quiet" active={advanced} title={tip('advanced', '源码和语法手册')} onClick={toggleAdvanced}>高级</Button>
      <Button
        icon={dark ? 'sun' : 'moon'}
        tone="quiet"
        title={dark ? '换成浅色' : '换成深色'}
        onClick={toggleDark}
      />
    </header>
  )
}

function Side() {
  const page = useStore((s) => s.page)
  const project = useStore((s) => s.project)
  const docs = useStore((s) => s.docs)
  const at = useStore((s) => s.at)
  const playing = useStore((s) => s.playing)
  return (
    <nav className="side">
      {NAV.map((n, i) => (
        <button key={n.page} type="button" title={`${n.label}（Ctrl+${i + 1}）`} className={page === n.page ? 'nav on' : 'nav'} onClick={() => useStore.setState({ page: n.page })}>
          <Icon name={n.icon} size={18} />
          {n.label}
        </button>
      ))}
      <div
        className="outline"
        onContextMenu={(e) => e.defaultPrevented || showMenu(e, [
          { label: '新场景', icon: 'plus', hint: hint('newScene'), run: () => void newScene() },
          { label: '新章节', icon: 'book', run: () => void newChapter() },
        ])}
      >
        {project.chapters.map((c) => (
          <section key={c.file}>
            <h2 onContextMenu={(e) => showMenu(e, chapterMenu(c.file))}>
              <span>{c.title}</span>
              <Button small tone="quiet" icon="more" title="章节操作" onClick={() => {
                const r = (document.activeElement as HTMLElement).getBoundingClientRect()
                showMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault: () => {} }, chapterMenu(c.file))
              }} />
            </h2>
            {(docs.get(c.file)?.scenes ?? []).map((s) => (
              <button key={s.id} type="button" className={`scene${at.scene === s.id && at.file === c.file ? ' on' : ''}${playing?.scene === s.id && playing.file === c.file ? ' playing' : ''}`} onClick={() => goTo({ file: c.file, scene: s.id }, undefined, page === 'graph' ? 'graph' : 'script')} onDoubleClick={() => goTo({ file: c.file, scene: s.id })} onContextMenu={(e) => showMenu(e, sceneMenu({ file: c.file, scene: s.id }))}>
                {s.title}
              </button>
            ))}
          </section>
        ))}
      </div>
      <button type="button" className="nav small" title={tip('keys')} onClick={() => useStore.setState({ dialog: 'keys' })}>
        <Icon name="keys" size={18} />
        快捷键
        <kbd>{hint('keys')}</kbd>
      </button>
    </nav>
  )
}
