// 一个演出标签的设置表单，由标签词典驱动。
import { useState } from 'react'
import { addScene } from '../../core/edit.ts'
import { attr, withAttr, type Tag } from '../../core/ks.ts'
import { buildEdges } from '../../core/graph.ts'
import { POSITIONS, valueProblem } from '../../core/names.ts'
import { faceCode } from '../../core/project.ts'
import { freeSpot, stageBefore } from '../../core/stage.ts'
import {
  characterOf, COND_OPS, findEntry, getBare, parseCond, parseSet, printCond, printSet, setBare, speedSteps, targetOf, withTarget,
  type CondExp, type Ctx, type Option, type Param, type SetExp,
} from '../../core/tags.ts'
import { promptBox } from '../dialogs.tsx'
import { attempt, change, useCtx, useStore } from '../store.ts'
import { Button, img } from '../ui.tsx'
import { newBackground, newCharacter, newPicture, newSound } from './insert.ts'

const NEW = '\u0000new'
const NONE = '\u0000none'

export function TagForm({ tag, onChange }: { tag: Tag; onChange: (t: Tag) => void }) {
  const ctx = useCtx()
  const entry = findEntry(tag, ctx)
  const [raw, setRaw] = useState(false)
  if (!entry) {
    return (
      <div className="form">
        <p className="muted">这条指令没有现成的表单，可以打开“高级”直接改源码。</p>
        <Raw tag={tag} onChange={onChange} />
      </div>
    )
  }
  return (
    <div className="form">
      <p className="form-summary">{entry.summary}</p>
      {entry.id === 'char' && (
        <Row label="谁">
          <Pick
            value={tag.name}
            options={ctx.project.characters.map((c) => ({ value: c.name, label: c.name }))}
            add={{ label: '新角色…', run: () => newCharacter((name) => onChange({ name, attrs: [{ name: spotFor(''), value: null }] })).then(() => null) }}
            onChange={(name) => {
              // 换人后，新角色没有的表情去掉
              const next = ctx.project.characters.find((c) => c.name === name)!
              const old = characterOf(tag, ctx)!.faces.map((f) => f.name)
              const kept = { name, attrs: tag.attrs.filter((a) => a.value !== null || !old.includes(a.name) || next.faces.some((f) => f.name === a.name)) }
              // 换成还没上场的人，就站到不挡着别人的地方
              const { project, docs, at, cursor } = useStore.getState()
              const on = stageBefore(project, docs, at, cursor).actors.some((a) => a.id === next.id)
              onChange(on ? kept : setBare(kept, POSITIONS.map((x) => x.name), spotFor(next.id)))
            }}
          />
        </Row>
      )}
      {entry.id === 'bg' && (
        <Row label="哪里">
          <Pick value={tag.name} options={ctx.project.backgrounds.map((b) => ({ value: b.name, label: b.name }))} onChange={(name) => onChange({ ...tag, name })} add={{ label: '新背景…', run: newBackground }} />
        </Row>
      )}
      {entry.params.map((p) => (
        <ParamRow key={p.label} p={p} tag={tag} ctx={ctx} onChange={onChange} />
      ))}
      {!entry.params.length && !['char', 'bg'].includes(entry.id) && <p className="muted">没有要设置的。</p>}
      <details className="form-raw" onToggle={(e) => setRaw(e.currentTarget.open)}>
        <summary>全部参数</summary>
        {raw && <Raw tag={tag} onChange={onChange} />}
      </details>
    </div>
  )
}

/** 光标所在的那张卡片演之前，哪里还空着。 */
function spotFor(id: string) {
  const { project, docs, at, cursor } = useStore.getState()
  return freeSpot(stageBefore(project, docs, at, cursor), id)
}

const Row = ({ label, children, hint }: { label: string; hint?: string; children: React.ReactNode }) => (
  <div className="form-row">
    <span title={hint}>{label}</span>
    <div>{children}</div>
  </div>
)

interface Add {
  label: string
  run: () => Promise<string | null | undefined>
}
function Pick({ value, options, onChange, add }: { value: string; options: Option[]; onChange: (v: string) => void; add?: Add }) {
  const known = options.some((o) => o.value === value)
  const pick = (v: string) => (v === NEW ? void add!.run().then((name) => name && onChange(name)) : onChange(v))
  const list = add ? [...options, { value: NEW, label: `＋ ${add.label}` }] : options
  if (options.length <= 8 && known) return <Chips value={value} options={list} onChange={pick} />
  return (
    <select value={value} onChange={(e) => pick(e.target.value)}>
      {!known && <option value={value}>{value ? `${value}（找不到）` : '请选择'}</option>}
      {list.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
/** 换 CG、音乐、音效时，当场添加一个新的。 */
const ADD: Record<string, Add> = {
  ev: { label: '新 CG…', run: () => newPicture() },
  bgm: { label: '选文件…', run: () => newSound('bgm') },
  se: { label: '选文件…', run: () => newSound('se') },
}

const Chips = ({ value, options, onChange }: { value: string; options: Option[]; onChange: (v: string) => void }) => (
  <div className="chips">
    {options.map((o) => (
      <button key={o.value} type="button" title={o.hint} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
        {o.label}
      </button>
    ))}
  </div>
)

function ParamRow({ p, tag, ctx, onChange }: { p: Param; tag: Tag; ctx: Ctx; onChange: (t: Tag) => void }) {
  if (p.kind === 'bare') {
    const options = p.options(ctx, tag)
    const names = options.map((o) => o.value)
    const now = getBare(tag, names)
    if (p.label === '表情') return <Faces tag={tag} now={now} ctx={ctx} onPick={(v) => onChange(setBare(tag, names, v))} />
    return (
      <Row label={p.label} hint={p.hint}>
        <Chips value={now ?? NONE} options={[{ value: NONE, label: p.none ?? '不变' }, ...options]} onChange={(v) => onChange(setBare(tag, names, v === NONE ? undefined : v))} />
      </Row>
    )
  }
  if (p.kind === 'pick') {
    const options = p.options(ctx, tag)
    const now = attr(tag, p.key)
    const list = p.none ? [{ value: NONE, label: p.none }, ...options] : options
    if (!options.length && !now && !(['file', 'play'].includes(p.key) && ADD[tag.name])) return p.none ? null : <Row label={p.label}><span className="muted">还没有可选的，请先到“素材”里添加。</span></Row>
    return (
      <Row label={p.label} hint={p.hint}>
        <Pick value={now ?? (p.none ? NONE : '')} options={list} onChange={(v) => onChange(withAttr(tag, p.key, v === NONE ? undefined : v))} add={['file', 'play'].includes(p.key) ? ADD[tag.name] : undefined} />
        {(tag.name === 'bgm' || tag.name === 'se') && now && <Listen kind={tag.name} name={now} />}
      </Row>
    )
  }
  if (p.kind === 'speed' || p.kind === 'amount') {
    const base = p.kind === 'speed' ? p.base(tag) : p.base
    const steps = p.kind === 'speed' ? speedSteps(base) : p.steps
    const now = attr(tag, p.key)
    const value = now === undefined ? base : Number(now)
    const custom = !steps.some((s) => s[1] === value)
    return (
      <Row label={p.label}>
        <Chips
          value={custom ? '' : String(value)}
          options={steps.map(([label, n]) => ({ value: String(n), label }))}
          onChange={(v) => onChange(withAttr(tag, p.key, Number(v) === base && p.key !== 'stop' && !['wait'].includes(tag.name) ? undefined : v))}
        />
        {custom && <span className="muted">自定：{now}</span>}
      </Row>
    )
  }
  if (p.kind === 'text') {
    return (
      <Row label={p.label}>
        <input value={attr(tag, p.key) ?? ''} placeholder={p.placeholder} onChange={(e) => onChange(withAttr(tag, p.key, e.target.value || undefined))} />
      </Row>
    )
  }
  if (p.kind === 'switch') {
    const on = attr(tag, p.key) !== undefined && attr(tag, p.key) !== '0'
    return (
      <Row label="">
        <label className="tick">
          <input type="checkbox" checked={on} onChange={(e) => onChange(withAttr(tag, p.key, e.target.checked ? p.on : undefined))} />
          {p.label}
        </label>
      </Row>
    )
  }
  if (p.kind === 'set') return <SetRow exp={attr(tag, 'exp') ?? ''} onChange={(v) => onChange(withAttr(tag, 'exp', v))} />
  if (p.kind === 'cond') return <CondRow label={p.label} optional={p.key !== 'exp'} exp={attr(tag, p.key)} onChange={(v) => onChange(withAttr(tag, p.key, v))} />
  return (
    <Row label={p.label}>
      <ScenePick value={tag} onPick={onChange} />
    </Row>
  )
}

function Faces({ tag, now, ctx, onPick }: { tag: Tag; now?: string; ctx: Ctx; onPick: (v: string | undefined) => void }) {
  const stamp = useStore((s) => s.stamp)
  const c = characterOf(tag, ctx)
  if (!c) return null
  return (
    <Row label="表情">
      <div className="faces">
        <button type="button" className={now === undefined ? 'on none' : 'none'} onClick={() => onPick(undefined)}>
          不变
        </button>
        {c.faces.map((f) => (
          <button key={f.name} type="button" className={now === f.name ? 'on' : ''} onClick={() => onPick(f.name)}>
            <img src={img(`data/fgimage/${c.id}_0_${faceCode(c, f.name)}.png`, 112, stamp, '390,40,420,420')} alt="" loading="lazy" />
            <span>{f.name}</span>
          </button>
        ))}
      </div>
    </Row>
  )
}

let audio: HTMLAudioElement | null = null
export function Listen({ kind, name }: { kind: 'bgm' | 'se' | 'voice'; name: string }) {
  const [on, setOn] = useState(false)
  return (
    <Button
      small
      icon={on ? 'stop' : 'play'}
      title={on ? '停止' : '试听'}
      onClick={() => {
        audio?.pause()
        audio?.dispatchEvent(new Event('ended'))
        if (on) return
        audio = new Audio(`krc://sound/${kind}/${encodeURIComponent(name)}`)
        audio.onended = () => setOn(false)
        setOn(true)
        void attempt(() => audio!.play()).then(() => audio?.error && setOn(false))
      }}
    />
  )
}

/** 选跳转去处，可以当场新建场景。 */
export function ScenePick({ value, onPick, title, empty }: { value: Tag; onPick: (t: Tag) => void; title?: string; /** 不选也没关系时，没选的样子。 */ empty?: string }) {
  const ctx = useCtx()
  const at = useStore((s) => s.at)
  const to = targetOf(value, ctx)
  const key = to ? `${to.file}|${to.id}` : ''
  const lost = !to && (attr(value, 'target') || attr(value, 'storage'))
  const pick = async (v: string) => {
    if (v === NEW) {
      const name = await promptBox({ title: '新场景', label: '场景标题', yes: '新建', value: title ?? '' })
      if (!name) return
      let id = ''
      change((s) => {
        // 接着建几场时照建的先后排：排在这一场已经通往的那几场后面
        const all = s.docs.get(at.file)!.scenes
        const mine = new Set(buildEdges(s.docs).flatMap((e) => (e.from.file === at.file && e.from.scene === at.scene && e.to?.file === at.file ? [e.to.scene] : [])))
        let k = all.findIndex((x) => x.id === at.scene)
        while (all[k + 1] && mine.has(all[k + 1].id)) k++
        const [docs, r] = addScene(s.docs, at.file, name, all[k].id)
        id = r.scene
        return { docs }
      })
      return onPick(withTarget(value, { file: at.file, id }, at.file))
    }
    const [file, id] = v.split('|')
    onPick(withTarget(value, id ? { file, id } : null, at.file))
  }
  return (
    <select className={key || (empty && !lost) ? '' : 'unset'} value={key} onChange={(e) => void pick(e.target.value)}>
      <option value="">{lost ? `找不到 ${attr(value, 'target') ?? attr(value, 'storage')}` : (empty ?? '选一个场景')}</option>
      {lost && empty && <option value="end">{empty}</option>}
      <option value={NEW}>＋ 新场景…</option>
      {ctx.project.chapters.map((c) => (
        <optgroup key={c.file} label={c.title}>
          {ctx.scenes
            .filter((s) => s.file === c.file && (c.file === at.file || s.first))
            .map((s) => (
              <option key={s.id} value={`${s.file}|${s.id}`}>
                {s.title}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  )
}

/** 选一个数值，没有时当场新建。 */
async function newValue(): Promise<string | null> {
  const { project } = useStore.getState()
  const name = await promptBox({ title: '新数值', label: '名字', yes: '新建', value: `${(project.characters[0]?.name ?? '').replace(/[^\p{L}\p{N}_]/gu, '')}好感`, hint: '比如“栞好感”。', problem: (v) => valueProblem(v, project.values.map((x) => x.name)) })
  if (name) change((s) => ({ project: { ...s.project, values: [...s.project.values, { name, kind: 'number', initial: 0 }] } }))
  return name
}
function ValuePick({ name, onPick }: { name: string; onPick: (name: string) => void }) {
  const values = useStore((s) => s.project.values)
  return (
    <select
      value={name}
      onChange={async (e) => {
        const v = e.target.value === NEW ? await newValue() : e.target.value
        if (v) onPick(v)
      }}
    >
      {!values.some((v) => v.name === name) && <option value={name}>{name ? `${name}（没登记）` : '选一个数值'}</option>}
      {values.map((v) => (
        <option key={v.name}>{v.name}</option>
      ))}
      <option value={NEW}>＋ 新数值…</option>
    </select>
  )
}

export function SetRow({ exp, onChange, label = '数值' }: { exp: string; onChange: (exp: string) => void; label?: string }) {
  const values = useStore((s) => s.project.values)
  const s: SetExp | null = parseSet(exp)
  if (exp && !s) {
    return (
      <Row label={label}>
        <input className="mono" value={exp} onChange={(e) => onChange(e.target.value)} />
      </Row>
    )
  }
  const cur = s ?? { name: '', op: '+=' as const, value: '1' }
  const flag = values.find((v) => v.name === cur.name)?.kind === 'flag'
  const put = (n: Partial<SetExp>) => onChange(printSet({ ...cur, ...n }))
  return (
    <Row label={label}>
      <ValuePick
        name={cur.name}
        onPick={(name) => {
          const f = useStore.getState().project.values.find((v) => v.name === name)?.kind === 'flag'
          put(f ? { name, op: '=', value: 'true' } : { name, ...(cur.value === 'true' || cur.value === 'false' ? { op: '+=', value: '1' } : {}) })
        }}
      />
      {cur.name &&
        (flag ? (
          <Chips value={cur.value} options={[{ value: 'true', label: '记下' }, { value: 'false', label: '取消' }]} onChange={(value) => put({ op: '=', value })} />
        ) : (
          <>
            <Chips value={cur.op} options={[{ value: '+=', label: '加' }, { value: '-=', label: '减' }, { value: '=', label: '变成' }]} onChange={(op) => put({ op: op as SetExp['op'] })} />
            <input className="num" type="number" value={cur.value} onChange={(e) => put({ value: e.target.value || '0' })} />
          </>
        ))}
    </Row>
  )
}

export function CondRow({ label, exp, onChange, optional }: { label: string; exp: string | undefined; onChange: (exp: string | undefined) => void; optional: boolean }) {
  const values = useStore((s) => s.project.values)
  const c: CondExp | null = exp ? parseCond(exp) : null
  if (exp === undefined || (!c && (exp === 'true' || exp === ''))) {
    const start = async () => {
      const v = values[0] ?? { name: (await newValue()) ?? '', kind: 'number' }
      if (v.name) onChange(printCond(v.kind === 'flag' ? { name: v.name, op: 'yes', value: '' } : { name: v.name, op: '>=', value: '1' }))
    }
    return (
      <Row label={label}>
        <Button small icon="plus" onClick={() => void start()}>
          {optional ? '加个条件' : '设置条件'}
        </Button>
      </Row>
    )
  }
  if (!c) {
    return (
      <Row label={label}>
        <input className="mono" value={exp} onChange={(e) => onChange(e.target.value)} />
        {optional && <Button small icon="close" tone="quiet" title="去掉条件" onClick={() => onChange(undefined)} />}
      </Row>
    )
  }
  const flag = values.find((v) => v.name === c.name)?.kind === 'flag' || c.op === 'yes' || c.op === 'no'
  const put = (n: Partial<CondExp>) => onChange(printCond({ ...c, ...n }))
  return (
    <Row label={label}>
      <ValuePick
        name={c.name}
        onPick={(name) => {
          const f = useStore.getState().project.values.find((v) => v.name === name)?.kind === 'flag'
          put(f ? { name, op: 'yes' } : { name, ...(flag ? { op: '>=', value: '1' } : {}) })
        }}
      />
      {flag ? (
        <Chips value={c.op} options={[{ value: 'yes', label: '已经发生' }, { value: 'no', label: '还没发生' }]} onChange={(op) => put({ op: op as CondExp['op'] })} />
      ) : (
        <>
          <select value={c.op} onChange={(e) => put({ op: e.target.value as CondExp['op'] })}>
            {COND_OPS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <input className="num" type="number" value={c.value} onChange={(e) => put({ value: e.target.value || '0' })} />
        </>
      )}
      {optional && <Button small icon="close" tone="quiet" title="去掉条件" onClick={() => onChange(undefined)} />}
    </Row>
  )
}

/** 全部参数的原样编辑。 */
function Raw({ tag, onChange }: { tag: Tag; onChange: (t: Tag) => void }) {
  return (
    <div className="raw">
      {tag.attrs.map((a, i) => (
        <div key={i}>
          <input value={a.name} aria-label="参数名" onChange={(e) => onChange({ ...tag, attrs: tag.attrs.with(i, { ...a, name: e.target.value.replace(/[\s=\]]/g, '') || a.name }) })} />
          <input value={a.value ?? ''} aria-label="参数值" placeholder={a.value === null ? '（只有名字）' : ''} onChange={(e) => onChange({ ...tag, attrs: tag.attrs.with(i, { ...a, value: e.target.value === '' && a.value === null ? null : e.target.value }) })} />
          <Button small icon="close" tone="quiet" title="删掉这个参数" onClick={() => onChange({ ...tag, attrs: tag.attrs.toSpliced(i, 1) })} />
        </div>
      ))}
      <Button small icon="plus" tone="quiet" onClick={() => onChange({ ...tag, attrs: [...tag.attrs, { name: 'time', value: '1000' }] })}>
        加参数
      </Button>
    </div>
  )
}
