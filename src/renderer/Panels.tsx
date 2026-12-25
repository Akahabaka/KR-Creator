// 角色、素材、数值、外观四个页面。
import { useEffect, useState } from 'react'
import type { SoundKind } from '../core/api.ts'
import { countUses, renameBackground, renameCharacter, renameFace, renamePicture, renameValue, showsPicture } from '../core/edit.ts'
import { attr } from '../core/ks.ts'
import { nameProblem, valueProblem } from '../core/names.ts'
import { addBackground, eveningHolder, faceCode, SHIORI, setOriginal, takenNames, THEME_ACCENT, THEME_OPACITY, type ImageTarget, type Background, type Character, type Face, type Project, type ThemeSettings } from '../core/project.ts'
import { valuesIn } from '../core/tags.ts'
import { BoxPreview } from './BoxPreview.tsx'
import { confirmBox, promptBox } from './dialogs.tsx'
import { busy, keyOf } from './commands.ts'
import { Icon } from './icons.tsx'
import { createCharacter, newBackground, newCharacter, newPicture } from './script/insert.ts'
import { Listen } from './script/TagForm.tsx'
import { attempt, call, change, editProject, reveal, useStore } from './store.ts'
import { Button, CommitInput, DropZone, editName, Empty, Field, img, itemMenu, Segments, type MenuItem } from './ui.tsx'

const takeImage = (source?: string) => attempt(() => call('importImage', ...(source ? [source] : [])))
export async function importImage(target: ImageTarget, source?: string) {
  const file = await takeImage(source)
  if (file) editProject((p) => setOriginal(p, target, file))
}
/** 有自己的图才有文件可看。 */
const showOriginal = (file?: string): MenuItem => ({ label: '在文件夹里显示', icon: 'folder', disabled: !file, run: () => void reveal(`originals/${file}`) })
const fileStem = (path: string) => path.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '')
/** 文件名里不能当名字的字符去掉。 */
const toName = (path: string) => fileStem(path).replace(/[\s=[\]"'`【】/|*;@&%<>:?\\.,()（）-]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, '图$1') || '图片'

/** 从体检点过来时，打开指定的那一项。 */
function useFocus(open: (item: string) => void) {
  const focus = useStore((s) => s.focus)
  useEffect(() => {
    if (!focus) return
    open(focus)
    useStore.setState({ focus: '' })
  }, [focus])
}

// ------------------------------------------------------------------ 角色

/** 把立绘放进角色的表情里，返回最后放的那个表情。 */
async function addFaces(id: string, paths: string[]): Promise<string> {
  let last = ''
  // 文件名正好是表情名就对号入座，否则新建一个表情
  for (const path of paths) {
    const file = await takeImage(path)
    const c = useStore.getState().project.characters.find((x) => x.id === id)
    if (!file || !c) continue
    const stem = toName(path)
    const names = c.faces.map((f) => f.name)
    const rest = stem.startsWith(c.name) ? stem.slice(c.name.length).replace(/^_+/, '') : stem
    let name = names.find((n) => stem === n || stem.endsWith(`_${n}`) || rest === n)
    // 只写了角色名，或头一张图又对不上表情：当成平时的样子，剧本里默认用的就是它
    if (!name && (!rest || (paths.length === 1 && c.faces.every((f) => !f.original)))) name = c.defaultFace
    if (!name) name = !nameProblem(rest) ? rest : nameProblem(`${rest}脸`) ? `表情${c.faces.length + 1}` : `${rest}脸`
    const face = name
    editProject((p) => setOriginal(names.includes(face) ? p : { ...p, characters: p.characters.map((x) => (x.id === id ? { ...x, faces: [...x.faces, { name: face }] } : x)) }, { kind: 'face', character: id, face }, file))
    last = face
  }
  return last
}
/** 还没有角色时把立绘拖进来：“栞_微笑.png”就建一个栞。 */
async function roleFromImages(paths: string[]) {
  const name = toName(paths[0] ?? '').split('_')[0]
  const made = nameProblem(name, takenNames(useStore.getState().project)) ? await newCharacter() : (await createCharacter(name), name)
  const c = useStore.getState().project.characters.find((x) => x.name === made)
  if (c) await addFaces(c.id, paths)
}

async function removeCharacter(c: Character) {
  const uses = countUses(useStore.getState().docs, (t) => t.name === c.name, c.name)
  if (await confirmBox({ title: '删除角色', text: uses ? `剧本里有 ${uses} 处用到${c.name}。删除后台词还在，但立绘指令会失效。要删除吗？` : `删除${c.name}？可以按 Ctrl+Z 撤销。`, yes: '删除', bad: true }))
    editProject((p) => ({ ...p, characters: p.characters.filter((x) => x.id !== c.id) }))
}
const editRole = () => editName(document.querySelector('.detail-head'))

export function Roles() {
  const project = useStore((s) => s.project)
  const stamp = useStore((s) => s.stamp)
  const sample = useStore((s) => s.sample)
  const [id, setId] = useState('')
  useFocus(setId)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (keyOf(e) !== 'F2' || e.defaultPrevented || busy()) return
      e.preventDefault()
      editRole()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const c = project.characters.find((x) => x.id === id) ?? project.characters[0]
  if (!c)
    return (
      <main className="page center">
        <DropZone className="no-role" onFiles={(f) => void roleFromImages(f)}>
          <Empty icon="role" title="还没有角色">
            先起个名字就行。没有立绘也能写，会先用占位图；有的话直接拖进来。{sample && `想马上试试，可以先用现成的角色${SHIORI}，自带水手服和冬装两张立绘。`}
          </Empty>
          <div className="row">
            <Button tone="main" icon="plus" onClick={() => void newCharacter()}>新角色</Button>
            {sample && <Button icon="role" onClick={() => void createCharacter(SHIORI)}>先用{SHIORI}</Button>}
          </div>
        </DropZone>
      </main>
    )
  return (
    <main className="page split">
      <nav className="list">
        {project.characters.map((x) => (
          <button key={x.id} type="button" className={x === c ? 'on' : ''} onClick={() => setId(x.id)} {...itemMenu(() => [
            { label: '改名', icon: 'edit', hint: 'F2', run: () => { setId(x.id); setTimeout(editRole) } },
            null,
            { label: '删除角色', icon: 'trash', hint: 'Delete', bad: true, run: () => void removeCharacter(x) },
          ])}>
            <img src={img(`data/fgimage/${x.id}_0_${faceCode(x, x.defaultFace)}.png`, 88, stamp, '390,40,420,420')} alt="" style={{ borderColor: x.color }} />
            {x.name}
          </button>
        ))}
        <Button icon="plus" tone="quiet" onClick={() => void newCharacter().then((name) => name && setId(useStore.getState().project.characters.find((x) => x.name === name)!.id))}>新角色</Button>
        {sample && !takenNames(project).includes(SHIORI) && <Button icon="role" tone="quiet" title="软件自带的现成角色，有两张立绘" onClick={() => void createCharacter(SHIORI)}>加入{SHIORI}</Button>}
      </nav>
      <Role key={c.id} c={c} project={project} />
    </main>
  )
}

function Role({ c, project }: { c: Character; project: Project }) {
  const stamp = useStore((s) => s.stamp)
  const [face, setFace] = useState(c.defaultFace)
  const shown = c.faces.find((f) => f.name === face) ?? c.faces[0]
  const put = (patch: Partial<Character>, merge?: string) => editProject((p) => ({ ...p, characters: p.characters.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }), merge)
  const rename = (name: string) =>
    change((s) => ({ docs: renameCharacter(s.docs, c.name, name), project: { ...s.project, characters: s.project.characters.map((x) => (x.id === c.id ? { ...x, name } : x)) } }))
  const problem = (v: string) => nameProblem(v, c.faces.map((f) => f.name))
  const pickImage = (f: Face) => void importImage({ kind: 'face', character: c.id, face: f.name })
  const renameIt = async (f: Face) => {
    const name = await promptBox({ title: '改表情名', label: '表情名', yes: '改好了', value: f.name, problem: (v) => (v === f.name ? '' : problem(v)) })
    if (!name || name === f.name) return
    change((s) => ({
      docs: renameFace(s.docs, c.name, f.name, name),
      project: { ...s.project, characters: s.project.characters.map((x) => (x.id === c.id ? { ...x, defaultFace: x.defaultFace === f.name ? name : x.defaultFace, faces: x.faces.map((y) => (y.name === f.name ? { ...y, name } : y)) } : x)) },
    }))
    setFace(name)
  }
  const removeIt = async (f: Face) => {
    const uses = countUses(useStore.getState().docs, (t) => t.name === c.name && t.attrs.some((a) => a.value === null && a.name === f.name))
    if ((uses || f.original) && !(await confirmBox({ title: '删除表情', text: `${uses ? `剧本里有 ${uses} 处用到“${f.name}”，删掉后要重新选。` : ''}要删除${c.name}的“${f.name}”吗？可以按 Ctrl+Z 撤销。`, yes: '删除', bad: true }))) return
    const faces = c.faces.filter((x) => x !== f)
    put({ faces, defaultFace: c.defaultFace === f.name ? faces[0].name : c.defaultFace })
    setFace(faces[0].name)
  }
  return (
    <div className="detail role">
      <div className="stage">
        <img src={img(`data/fgimage/${c.id}_0_${faceCode(c, shown.name)}.png`, 600, stamp)} alt={`${c.name} ${shown.name}`} />
        <span>{shown.original ? shown.name : `${shown.name}（占位图）`}</span>
      </div>
      <div className="detail-form">
        <div className="detail-head">
          <Field label="名字" hint="改名会同时改掉剧本里所有用到的地方。">
            <CommitInput value={c.name} onCommit={rename} problem={(v) => nameProblem(v, takenNames(project, c.name))} />
          </Field>
          <Field label="代表色">
            <input type="color" value={c.color} onChange={(e) => put({ color: e.target.value }, `color${c.id}`)} />
          </Field>
          <Button icon="trash" tone="quiet" title="删除角色" onClick={() => void removeCharacter(c)} />
        </div>
        <h3>表情</h3>
        <DropZone className="face-grid" onFiles={(f) => void addFaces(c.id, f).then((name) => name && setFace(name))}>
          {c.faces.map((f) => (
            <DropZone key={f.name} className={`face${f === shown ? ' on' : ''}${f.original ? '' : ' missing'}`} onFiles={([p]) => void importImage({ kind: 'face', character: c.id, face: f.name }, p)} onClick={() => setFace(f.name)} menu={itemMenu(() => [
              { label: f.original ? '换图…' : '选图片…', icon: 'image', run: () => pickImage(f) },
              { label: '改名', icon: 'edit', hint: 'F2', run: () => void renameIt(f) },
              { label: '设为平时的表情', icon: 'star', disabled: c.defaultFace === f.name, run: () => put({ defaultFace: f.name }) },
              showOriginal(f.original),
              null,
              { label: '删除', icon: 'trash', hint: 'Delete', bad: true, disabled: c.faces.length < 2, run: () => void removeIt(f) },
            ])}>
              <img src={img(`data/fgimage/${c.id}_0_${faceCode(c, f.name)}.png`, 160, stamp, '390,40,420,420')} alt="" />
              <span>{f.name}</span>
              {c.defaultFace === f.name && <em>平时</em>}
            </DropZone>
          ))}
          <button
            type="button"
            className="face add"
            onClick={async () => {
              const name = await promptBox({ title: '新表情', label: '表情名', yes: '新建', hint: '比如“大笑”“得意”。', problem })
              if (!name) return
              put({ faces: [...c.faces, { name }] })
              setFace(name)
            }}
          >
            <Icon name="plus" size={22} />
            <span>新表情</span>
          </button>
        </DropZone>
        <p className="muted">把立绘拖到对应的表情上。一次拖多张也行，文件名和表情名一样会自动对上。</p>
        <div className="face-tools">
          <strong>{shown.name}</strong>
          <Button small icon="image" onClick={() => pickImage(shown)}>{shown.original ? '换图' : '选图片'}</Button>
          <Button small icon="edit" onClick={() => void renameIt(shown)}>改名</Button>
          <Button small icon="star" disabled={c.defaultFace === shown.name} onClick={() => put({ defaultFace: shown.name })}>设为平时的表情</Button>
          <Button small icon="trash" tone="bad" disabled={c.faces.length < 2} onClick={() => void removeIt(shown)}>删除</Button>
        </div>
        {c.faces.some((f) => f.original) && (
          <>
            <h3>站姿微调</h3>
            <div className="sliders">
              <Slider label="大小" value={c.size} min={60} max={150} unit="%" onChange={(size) => put({ size }, `size${c.id}`)} />
              <Slider label="上下" value={c.offsetY} min={-400} max={600} step={10} unit="" onChange={(offsetY) => put({ offsetY }, `y${c.id}`)} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const Slider = ({ label, value, min, max, step = 1, unit, onChange }: { label: string; value: number; min: number; max: number; step?: number; unit: string; onChange: (v: number) => void }) => (
  <label className="slider">
    <span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    <output>{value}{unit}</output>
  </label>
)

// ------------------------------------------------------------------ 素材

const TABS = [
  { value: 'backgrounds', label: '背景' },
  { value: 'pictures', label: 'CG' },
  { value: 'bgm', label: '音乐' },
  { value: 'se', label: '音效' },
  { value: 'voice', label: '语音' },
] as const
type Tab = (typeof TABS)[number]['value']

export function Assets() {
  const [tab, setTab] = useState<Tab>('backgrounds')
  useFocus((v) => TABS.some((t) => t.value === v) && setTab(v as Tab))
  return (
    <main className="page assets">
      <header className="page-head">
        <h1>素材</h1>
        <Segments value={tab} options={[...TABS]} onChange={setTab} />
      </header>
      {tab === 'backgrounds' ? <Backgrounds /> : tab === 'pictures' ? <Pictures /> : <SoundList key={tab} kind={tab} />}
    </main>
  )
}

const TIME_LABEL = { day: '白天', eve: '黄昏', ngt: '夜晚' } as const
function Backgrounds() {
  const project = useStore((s) => s.project)
  const stamp = useStore((s) => s.stamp)
  const add = async (paths: string[]) => {
    for (const path of paths) {
      const file = await takeImage(path)
      if (!file) continue
      const { project: p } = useStore.getState()
      let name = toName(path)
      const same = p.backgrounds.some((b) => b.name === name)
      if (!same) for (let n = 2; nameProblem(name, takenNames(p)); n++) name = `${toName(path)}${n}`
      editProject((q) => {
        const next = same ? q : addBackground(q, name)[0]
        return setOriginal(next, { kind: 'background', background: next.backgrounds.find((b) => b.name === name)!.id, time: 'day' }, file)
      })
    }
  }
  return (
    <DropZone className="wall" onFiles={(f) => void add(f)}>
      {project.backgrounds.map((b) => (
        <BackgroundCard key={b.id} b={b} project={project} stamp={stamp} />
      ))}
      <button type="button" className="tile add" onClick={() => void newBackground()}>
        <Icon name="plus" size={24} />
        新背景
        <small>也可以把图片直接拖进来</small>
      </button>
    </DropZone>
  )
}
function BackgroundCard({ b, project, stamp }: { b: Background; project: Project; stamp: number }) {
  const remove = async () => {
    const uses = countUses(useStore.getState().docs, (t) => t.name === b.name)
    if (await confirmBox({ title: '删除背景', text: uses ? `剧本里有 ${uses} 处用到“${b.name}”，删除后会失效。要删除吗？` : `删除“${b.name}”？`, yes: '删除', bad: true })) editProject((p) => ({ ...p, backgrounds: p.backgrounds.filter((x) => x.id !== b.id) }))
  }
  const pick = (time: 'day' | 'eve' | 'ngt') => void importImage({ kind: 'background', background: b.id, time })
  return (
    <div
      className="tile"
      {...itemMenu((el) => [
        { label: b.originals.day ? '换图…' : '选图片…', icon: 'image', run: () => pick('day') },
        { label: b.originals.eve ? '换掉黄昏的图…' : '加黄昏的图…', icon: 'sun', run: () => pick('eve') },
        { label: b.originals.ngt ? '换掉夜晚的图…' : '加夜晚的图…', icon: 'moon', run: () => pick('ngt') },
        { label: '改名', icon: 'edit', hint: 'F2', run: () => editName(el) },
        showOriginal(b.originals.day),
        null,
        { label: '删除', icon: 'trash', hint: 'Delete', bad: true, run: () => void remove() },
      ])}
    >
      <DropZone className="tile-img" title="点击换图，或把图片拖到这里" onClick={() => pick('day')} onFiles={([p]) => void importImage({ kind: 'background', background: b.id, time: 'day' }, p)}>
        <img src={img(`data/bgimage/${b.id}_day.png`, 480, stamp)} alt={b.name} />
        {!b.originals.day && <em>占位图</em>}
      </DropZone>
      <div className="tile-foot">
        <CommitInput value={b.name} problem={(v) => nameProblem(v, takenNames(project, b.name))} onCommit={(name) => change((s) => ({ docs: renameBackground(s.docs, b.name, name), project: { ...s.project, backgrounds: s.project.backgrounds.map((x) => (x.id === b.id ? { ...x, name } : x)), theme: { ...s.project.theme, titlePicture: s.project.theme.titlePicture === b.name ? name : s.project.theme.titlePicture } } }))} />
        <Button small icon="trash" tone="quiet" title="删除" onClick={() => void remove()} />
      </div>
      <div className="times">
        {(['eve', 'ngt'] as const).map((t) => (
          <DropZone key={t} className={b.originals[t] ? 'has' : ''} title={b.originals[t] ? `换掉${TIME_LABEL[t]}的图` : t === 'eve' && eveningHolder(b) ? `现在是占位图。点击添加${TIME_LABEL[t]}的图` : `没有单独的图，会用白天的图自动调色。点击添加${TIME_LABEL[t]}的图`} onClick={() => pick(t)} onFiles={([p]) => void importImage({ kind: 'background', background: b.id, time: t }, p)}>
            {TIME_LABEL[t]}
            <small>{b.originals[t] ? '有单独的图' : t === 'eve' && eveningHolder(b) ? '占位图' : '自动调色'}</small>
          </DropZone>
        ))}
      </div>
    </div>
  )
}

function Pictures() {
  const project = useStore((s) => s.project)
  const stamp = useStore((s) => s.stamp)
  const names = project.pictures.map((p) => p.name)
  const remove = async (name: string) => {
    const uses = countUses(useStore.getState().docs, (t) => showsPicture(t, name))
    if (await confirmBox({ title: '删除 CG', text: uses ? `剧本里有 ${uses} 处用到“${name}”，删除后会失效。要删除吗？` : `删除“${name}”？`, yes: '删除', bad: true })) editProject((p) => ({ ...p, pictures: p.pictures.filter((x) => x.name !== name) }))
  }
  const add = async (paths: string[]) => {
    for (const path of paths) {
      const file = await takeImage(path)
      if (!file) continue
      const { pictures } = useStore.getState().project
      let name = toName(path)
      const same = pictures.some((x) => x.name === name)
      if (!same) for (let n = 2; nameProblem(name, pictures.map((x) => x.name)); n++) name = `${toName(path)}${n}`
      editProject((q) => setOriginal(same ? q : { ...q, pictures: [...q.pictures, { name }] }, { kind: 'picture', name }, file))
    }
  }
  return (
    <DropZone className="wall" onFiles={(f) => void add(f)}>
      {project.pictures.map((c) => (
        <div
          className="tile"
          key={c.name}
          {...itemMenu((el) => [
            { label: c.original ? '换图…' : '选图片…', icon: 'image', run: () => void importImage({ kind: 'picture', name: c.name }) },
            { label: '改名', icon: 'edit', hint: 'F2', run: () => editName(el) },
            showOriginal(c.original),
            null,
            { label: '删除', icon: 'trash', hint: 'Delete', bad: true, run: () => void remove(c.name) },
          ])}
        >
          <DropZone className="tile-img" title="点击换图，或把图片拖到这里" onClick={() => void importImage({ kind: 'picture', name: c.name })} onFiles={([p]) => void importImage({ kind: 'picture', name: c.name }, p)}>
            <img src={img(`data/evimage/${c.name}.png`, 480, stamp)} alt={c.name} />
            {!c.original && <em>占位图</em>}
          </DropZone>
          <div className="tile-foot">
            <CommitInput value={c.name} problem={(v) => nameProblem(v, names.filter((n) => n !== c.name))} onCommit={(name) => change((s) => ({ docs: renamePicture(s.docs, c.name, name), project: { ...s.project, pictures: s.project.pictures.map((x) => (x.name === c.name ? { ...x, name } : x)), theme: { ...s.project.theme, titlePicture: s.project.theme.titlePicture === c.name ? name : s.project.theme.titlePicture } } }))} />
            <Button small icon="trash" tone="quiet" title="删除" onClick={() => void remove(c.name)} />
          </div>
        </div>
      ))}
      <button type="button" className="tile add" onClick={() => void newPicture()}>
        <Icon name="plus" size={24} />
        新 CG
        <small>也可以把图片直接拖进来</small>
      </button>
    </DropZone>
  )
}

const SOUND_TEXT = {
  bgm: { what: '音乐', hint: '循环播放的背景音乐。' },
  se: { what: '音效', hint: '脚步声、门铃这类短声音。' },
  voice: { what: '语音', hint: '角色配音。在角色卡片的“语音”里选用，跟着下一句台词播放。' },
}
function SoundList({ kind }: { kind: SoundKind }) {
  const list = useStore((s) => s.sounds[kind])
  const add = async (sources?: string[]) => {
    const got = await attempt(() => call('importSounds', kind, ...(sources ? [sources] : [])))
    if (!got) return
    useStore.setState({ sounds: got })
  }
  const { what, hint } = SOUND_TEXT[kind]
  const remove = async (name: string) => {
    const uses = countUses(useStore.getState().docs, (t) => (kind === 'voice' ? attr(t, 'voice') === name : t.name === kind && attr(t, 'play') === name))
    const title = kind === 'bgm' && useStore.getState().project.titleBgm === name
    if (!(await confirmBox({ title: `删除${what}`, text: `${uses ? `剧本里有 ${uses} 处用到“${name}”。` : ''}${title ? '它是标题画面的音乐，删掉后标题画面就没有音乐了。' : ''}声音文件会从作品里删掉，不能撤销。要删除“${name}”吗？`, yes: '删除', bad: true }))) return
    const got = await attempt(() => call('removeSound', kind, name))
    if (!got) return
    useStore.setState({ sounds: got })
    if (title) editProject((p) => ({ ...p, titleBgm: '' }))
  }
  return (
    <DropZone className="sounds" onFiles={(f) => void add(f)}>
      <p className="muted">{hint}支持 MP3、OGG、OPUS、WAV、M4A、FLAC。</p>
      {list.map((name) => (
        <div
          key={name}
          className="sound"
          {...itemMenu(() => [
            { label: '在文件夹里显示', icon: 'folder', run: () => void attempt(() => call('revealSound', kind, name)) },
            null,
            { label: `删除${what}`, icon: 'trash', hint: 'Delete', bad: true, run: () => void remove(name) },
          ])}
        >
          <Listen kind={kind} name={name} />
          <span>{name}</span>
          <Button small icon="trash" tone="quiet" title="删除" onClick={() => void remove(name)} />
        </div>
      ))}
      <Button icon="import" onClick={() => void add()}>添加{what}</Button>
      {!list.length && <p className="muted">也可以把声音文件直接拖进来。</p>}
    </DropZone>
  )
}

// ------------------------------------------------------------------ 数值

export function Values() {
  const values = useStore((s) => s.project.values)
  const docs = useStore((s) => s.docs)
  const names = values.map((v) => v.name)
  const add = async (kind: 'number' | 'flag') => {
    const name = await promptBox({ title: kind === 'number' ? '新的数值' : '新的经历', label: '名字', yes: '新建', hint: kind === 'number' ? '比如“栞好感”。' : '比如“去过天台”。', problem: (v) => valueProblem(v, names) })
    if (name) editProject((p) => ({ ...p, values: [...p.values, { name, kind, initial: 0 }] }))
  }
  const put = (name: string, patch: object, merge?: string) => editProject((p) => ({ ...p, values: p.values.map((v) => (v.name === name ? { ...v, ...patch } : v)) }), merge)
  const usesOf = (name: string) => countUses(docs, (t) => t.attrs.some((a) => a.value !== null && ['exp', 'cond', 'eval'].includes(a.name) && valuesIn(a.value).includes(name)))
  const remove = async (name: string) => {
    const n = usesOf(name)
    if (!n || (await confirmBox({ title: '删除数值', text: `剧本里有 ${n} 处用到“${name}”，删除后这些地方会出问题。要删除吗？`, yes: '删除', bad: true }))) editProject((p) => ({ ...p, values: p.values.filter((x) => x.name !== name) }))
  }
  return (
    <main className="page values">
      <header className="page-head">
        <h1>数值</h1>
        <p>记住玩家的选择：好感度是数字，经历是“发生过没有”。在剧本里用“改数值”和“如果”来使用。</p>
      </header>
      {values.length > 0 && (
        <table>
          <thead>
            <tr><th>名字</th><th>类型</th><th>一开始</th><th>用到</th><th /></tr>
          </thead>
          <tbody>
            {values.map((v) => (
              <tr
                key={v.name}
                {...itemMenu((el) => [
                  { label: '改名', icon: 'edit', hint: 'F2', run: () => editName(el) },
                  null,
                  { label: '删除', icon: 'trash', hint: 'Delete', bad: true, run: () => void remove(v.name) },
                ])}
              >
                <td><CommitInput value={v.name} problem={(x) => valueProblem(x, names.filter((n) => n !== v.name))} onCommit={(name) => change((s) => ({ docs: renameValue(s.docs, v.name, name), project: { ...s.project, values: s.project.values.map((x) => (x.name === v.name ? { ...x, name } : x)) } }))} /></td>
                <td>{v.kind === 'number' ? '数字' : '经历'}</td>
                <td>{v.kind === 'number' ? <input className="num" type="number" value={v.initial} onChange={(e) => put(v.name, { initial: Number(e.target.value) || 0 }, `v${v.name}`)} /> : <Segments value={v.initial ? 1 : 0} options={[{ value: 0, label: '没发生' }, { value: 1, label: '已发生' }]} onChange={(n) => put(v.name, { initial: n })} />}</td>
                <td>{usesOf(v.name)} 处</td>
                <td><Button small icon="trash" tone="quiet" title="删除" onClick={() => void remove(v.name)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        <Button icon="plus" tone={values.length ? 'plain' : 'main'} onClick={() => void add('number')}>加一个数字</Button>
        <Button icon="plus" onClick={() => void add('flag')}>加一个经历</Button>
      </div>
    </main>
  )
}

// ------------------------------------------------------------------ 外观

const THEMES: { id: ThemeSettings['id']; name: string; hint: string }[] = [
  { id: 'plain', name: '素颜', hint: '默认，黑底白字，不加修饰' },
  { id: 'kagex', name: 'KAGEX 示例', hint: '备选，引擎示例作品的紫色界面' },
  { id: 'campus', name: '清新校园', hint: '备选，明亮的蓝色' },
  { id: 'noir', name: '深色悬疑', hint: '备选，黑底红字' },
]
const TITLE_MENU = ['start', 'continue', 'extra', 'config', 'exit']
const MENU_WIDTH = 400
const FULL_LINES = ['放学后的教室里只剩我一个人。', '窗外的蝉叫得很响。', '【栞】', '你还没回去吗？', '回过头，栞站在门口。']

export function Look() {
  const [view, setView] = useState<'title' | 'bottom' | 'full'>('title')
  const project = useStore((s) => s.project)
  const stamp = useStore((s) => s.stamp)
  const progress = useStore((s) => s.progress)
  const bgm = useStore((s) => s.sounds.bgm)
  const th = project.theme
  const put = (patch: Partial<ThemeSettings>, merge?: string) => editProject((p) => ({ ...p, theme: { ...p.theme, ...patch } }), merge)
  return (
    <main className="page look">
      <header className="page-head">
        <h1>外观</h1>
        <p>标题画面、对话框和菜单的样子。换主题只要几秒，不影响剧本。</p>
      </header>
      <div className="look-body">
        <div className="look-side">
          <div className="look-view">
            {view === 'title' ? (
              <>
                <img src={img('data/image/title.png', 960, stamp)} alt="标题画面" />
                {TITLE_MENU.map((n, i) => (
                  <img key={n} className="at" style={{ left: `${(150 / 1920) * 100}%`, top: `${((520 + 84 * i) / 1080) * 100}%`, width: `${(MENU_WIDTH / 1920) * 100}%` }} src={img(`data/image/${n}_normal.png`, 480, stamp)} alt="" />
                ))}
              </>
            ) : (
              <>
                {project.backgrounds[0] && <img src={img(`data/bgimage/${project.backgrounds[0].id}_day.png`, 960, stamp)} alt="" />}
                <BoxPreview theme={th} full={view === 'full'} stamp={stamp} speaker={view === 'full' ? null : '栞'} lines={view === 'full' ? FULL_LINES : ['你还没回去吗？']} />
              </>
            )}
            {progress && <span className="busy">{progress}…</span>}
          </div>
          <Segments value={view} options={[{ value: 'title', label: '标题画面' }, { value: 'bottom', label: '对话框在下方' }, { value: 'full', label: '对话框铺满' }]} onChange={setView} />
          <p className="muted">对话框平时在画面下方。想让哪个场景铺满，就在那个场景的剧本里插入“对话框铺满”。</p>
        </div>
        <div className="look-form">
          <h3>界面主题</h3>
          <div className="themes">
            {THEMES.map((x) => (
              <button key={x.id} type="button" className={th.id === x.id ? 'on' : ''} onClick={() => th.id !== x.id && put({ id: x.id, accent: THEME_ACCENT[x.id], windowOpacity: THEME_OPACITY[x.id] })}>
                <i style={{ background: THEME_ACCENT[x.id] }} />
                <b>{x.name}</b>
                <span>{x.hint}</span>
              </button>
            ))}
          </div>
          <Field label="主色">
            <span className="row">
              <input type="color" value={th.accent} onChange={(e) => put({ accent: e.target.value }, 'accent')} />
              {th.accent !== THEME_ACCENT[th.id] && <Button small icon="undo" onClick={() => put({ accent: THEME_ACCENT[th.id] })}>恢复原色</Button>}
            </span>
          </Field>
          <Slider label="对话框" value={th.windowOpacity} min={30} max={100} step={5} unit="%" onChange={(windowOpacity) => put({ windowOpacity }, 'opacity')} />
          <Field label="文字大小">
            <Segments value={th.fontSize} options={[{ value: 34, label: '小' }, { value: 39, label: '标准' }, { value: 46, label: '大' }]} onChange={(fontSize) => put({ fontSize })} />
          </Field>
          <label className="tick">
            <input type="checkbox" checked={th.showFace} onChange={(e) => put({ showFace: e.target.checked })} />
            对话框左边显示说话人的脸
          </label>
          <h3>标题画面</h3>
          <Field label="作品名">
            <CommitInput value={project.title} problem={(v) => (v ? '' : '作品名不能为空')} onCommit={(title) => editProject((p) => ({ ...p, title }))} />
          </Field>
          <Field label="底图">
            <select value={th.titlePicture} onChange={(e) => put({ titlePicture: e.target.value })}>
              <option value="">主题自带</option>
              {project.backgrounds.map((b) => <option key={b.id}>{b.name}</option>)}
              {project.pictures.map((c) => <option key={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="音乐">
            <select value={project.titleBgm} onChange={(e) => editProject((p) => ({ ...p, titleBgm: e.target.value }))}>
              <option value="">没有</option>
              {bgm.map((b) => <option key={b}>{b}</option>)}
            </select>
          </Field>
        </div>
      </div>
    </main>
  )
}
