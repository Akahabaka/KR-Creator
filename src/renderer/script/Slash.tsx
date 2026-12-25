// 斜杠菜单：输入 / 或行首的顿号，挑一个演出插进来。
import { useEffect, useRef } from 'react'
import { GROUPS, LISTED, type Ctx, type Entry } from '../../core/tags.ts'
import { entryIcon, Icon, type IconName } from '../icons.tsx'
import { Popover } from '../ui.tsx'

export interface SlashItem {
  key: string
  label: string
  hint: string
  group: string
  icon: IconName
  entry?: Entry
  /** 直接插入的源码，如某个角色或某首曲子。 */
  source?: string
}

/** 拼音、首字母和别的叫法，怎么打都能找到。 */
const INITIALS: Record<string, string> = {
  char: 'juese lihui js lh 立绘 人物 上场 退场 表情 动作', bg: 'beijing bj 场景图 换景 转场 zhuanchang zc', ev: 'cg', evhide: 'shouqi cg', initscene: 'qingkong qk 清屏', bgm: 'yinyue yy bgm 配乐 曲子', bgmstop: 'tingzhi yinyue tz', se: 'yinxiao yx se 声音', sestop: 'tingzhi yinxiao', choice: 'xuanxiang xx 分支 选择', if: 'ruguo rg if 条件', set: 'shuzhi haogan sz hg 好感 变量', jump: 'tiaozhuan qu tz jump 跳转',
  ending: 'jieshu jieju js jj 结局', wait: 'dengdai dd 停一下', msgoff: 'duihuakuang dhk', quake: 'zhendong zd 震屏 抖动', thud: 'zhen', rumble: 'huangdong hd', closeup: 'jingtou tuijin jt tj 特写 放大', pan: 'jingtou pingyi jt py', closeupend: 'jingtou fuwei fw', dim: 'bianan ba', whiten: 'bianbai bb', undim: 'huifu hf', flash: 'shanbai sb', flashred: 'shanhong sh', memory: 'huiyi hy', letterbox: 'kuanyinmu kym', glitch: 'guzhang gz',
  big: 'dazi dz', small: 'xiaozi xz', red: 'hongzi hz', gold: 'jinzi jz', shake: 'douzi dz', wave: 'bolang bl', pulse: 'xintiao xt', rainbow: 'caihong ch', slow: 'manman mm', fast: 'feikuai fk', pause: 'tingdun td', ruby: 'zhuyin zy', click: 'dianji dj', br: 'huanhang hh', rise: 'fuxian fx', drop: 'diaoluo dl', memoryend: 'huiyi jieshu', letterboxend: 'kuanyinmu jieshu',
}

export function slashItems(query: string, ctx: Ctx, inline: boolean): SlashItem[] {
  const q = query.toLowerCase()
  const out: SlashItem[] = []
  const hit = (...s: string[]) => !q || s.some((x) => x.toLowerCase().includes(q))
  const { project: p, sounds } = ctx
  if (!inline && q) {
    // 打了名字就直接列出对应的角色、背景、曲子
    for (const c of p.characters) if (hit(c.name)) out.push({ key: `c${c.id}`, label: c.name, hint: '上场或换表情', group: GROUPS.role, icon: 'role', source: `[${c.name} ${c.defaultFace} 居中]` })
    for (const b of p.backgrounds) if (hit(b.name)) out.push({ key: `b${b.id}`, label: b.name, hint: '换到这个背景', group: GROUPS.picture, icon: 'image', source: `[${b.name} 白天 trans="淡化"]` })
    for (const c of p.pictures) if (hit(c.name)) out.push({ key: `p${c.name}`, label: c.name, hint: '显示这张 CG', group: GROUPS.picture, icon: 'star', source: `[ev file="${c.name}" trans="淡化"]` })
    for (const b of sounds.bgm) if (hit(b)) out.push({ key: `m${b}`, label: b, hint: '播放这首音乐', group: GROUPS.sound, icon: 'music', source: `[bgm play="${b}"]` })
    for (const b of sounds.se) if (hit(b)) out.push({ key: `s${b}`, label: b, hint: '播放这个音效', group: GROUPS.sound, icon: 'sound', source: `[se play="${b}"]` })
  }
  for (const e of LISTED) {
    if (e.group === 'deep' || ['elsif', 'else', 'endif', 'reset'].includes(e.id) || !!e.inline !== inline) continue
    if (hit(e.title, INITIALS[e.id] ?? '')) out.push({ key: e.id, label: e.title, hint: e.summary, group: GROUPS[e.group], icon: entryIcon(e.id, e.group), entry: e })
  }
  return out
}

export function SlashMenu({ at, items, cursor, onHover, onPick, onClose }: { at: { x: number; y: number; flip: number }; items: SlashItem[]; cursor: number; onHover: (n: number) => void; onPick: (i: SlashItem) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
  }, [cursor])
  return (
    <Popover at={at} onClose={onClose} className="slash" focus={false}>
      <div ref={ref} className="menu-list" onMouseDown={(e) => e.preventDefault()}>
        {items.map((i, n) => (
          <div key={i.key}>
            {i.group !== items[n - 1]?.group && <h4>{i.group}</h4>}
            <button type="button" className={n === cursor ? 'on' : ''} onMouseMove={() => onHover(n)} onClick={() => onPick(i)}>
              <Icon name={i.icon} size={16} />
              <span>{i.label}</span>
              <em>{i.hint}</em>
            </button>
          </div>
        ))}
        {!items.length && <p className="muted">没有找到。换个词试试，或按 Esc 当成文字留下</p>}
      </div>
    </Popover>
  )
}
