// 标签词典：同一份资料驱动卡片表单、插入菜单、源码补全和语法手册。
import { attr, withAttr, type Tag } from './ks.ts'
import { ACTIONS, DISTANCES, LEAVE, POSITIONS, TIMES, TRANSITION_DEFAULT_TIME, TRANSITIONS } from './names.ts'
import type { Character, Project } from './project.ts'

export interface SceneInfo {
  file: string
  id: string
  title: string
  chapter: string
  /** 章节里的第一个场景。跨章节只应跳到这里。 */
  first: boolean
}
export interface Ctx {
  project: Project
  sounds: { bgm: string[]; se: string[]; voice: string[] }
  scenes: SceneInfo[]
  file: string
}
export interface Option {
  value: string
  label: string
  hint?: string
}
type Options = (ctx: Ctx, tag: Tag) => Option[]
export type Param = { label: string; hint?: string } & (
  | { kind: 'bare'; options: Options; none?: string }
  | { kind: 'pick'; key: string; options: Options; none?: string }
  | { kind: 'speed'; key: string; base: (tag: Tag) => number }
  | { kind: 'amount'; key: string; base: number; steps: [string, number][] }
  | { kind: 'text'; key: string; placeholder?: string }
  | { kind: 'switch'; key: string; on: string | null }
  | { kind: 'set' }
  | { kind: 'cond'; key: 'exp' | 'cond' | 'eval' }
  | { kind: 'scene' }
)

export const GROUPS = {
  picture: '背景与 CG',
  role: '角色',
  camera: '镜头与画面',
  sound: '声音',
  text: '文字演出',
  story: '剧情走向',
  deep: '进阶',
} as const
export type GroupId = keyof typeof GROUPS

export interface Entry {
  id: string
  group: GroupId
  title: string
  /** 标签名；角色和背景的标签名就是它们自己的名字，由 match 判断。 */
  names: string[]
  match?: (tag: Tag, ctx: Ctx) => boolean
  summary: string
  detail?: string
  params: Param[]
  example: string
  /** 插入时写进源码的内容，默认用示例。 */
  insert?: (ctx: Ctx) => string
  /** 夹在台词里用的。 */
  inline?: boolean
  /** 成对使用时的收尾标签。 */
  closing?: string
  describe?: (tag: Tag, ctx: Ctx) => string
}

const named = (list: { name: string; hint: string }[]): Option[] => list.map((x) => ({ value: x.name, label: x.name, hint: x.hint }))
const plain = (list: string[]): Option[] => list.map((x) => ({ value: x, label: x }))
const transOptions = named(TRANSITIONS)
const joined = (...parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ')

export const characterOf = (tag: Tag, ctx: Ctx): Character | undefined => ctx.project.characters.find((c) => c.name === tag.name)
const backgroundOf = (tag: Tag, ctx: Ctx) => ctx.project.backgrounds.find((b) => b.name === tag.name)

const TRANS: Param = { kind: 'pick', key: 'trans', label: '变化方式', options: () => transOptions, none: '默认' }
const TRANS_SPEED: Param = { kind: 'speed', key: 'time', label: '快慢', base: (t) => TRANSITION_DEFAULT_TIME[attr(t, 'trans') ?? ''] || 1000 }
const speed = (base: number): Param => ({ kind: 'speed', key: 'time', label: '快慢', base: () => base })
const bareIn = (tag: Tag, names: string[]) => tag.attrs.find((a) => a.value === null && names.includes(a.name))?.name

export const ENTRIES: Entry[] = [
  {
    id: 'char',
    group: 'role',
    title: '角色',
    names: [],
    match: (t, c) => !!characterOf(t, c),
    summary: '让角色上场、换表情、换位置、做动作或退场。',
    detail: '方括号里先写角色名，后面用空格隔开想要的变化，顺序随意，没写的保持不变。已经在场的角色只写新表情就能换脸。',
    params: [
      { kind: 'bare', label: '表情', options: (c, t) => plain(characterOf(t, c)?.faces.map((f) => f.name) ?? []), none: '不变' },
      { kind: 'bare', label: '位置', options: () => named(POSITIONS), none: '不变' },
      { kind: 'bare', label: '远近', options: () => named(DISTANCES), none: '不变' },
      { kind: 'bare', label: '动作', options: () => named(ACTIONS), none: '没有' },
      { kind: 'bare', label: '在场', options: () => [{ value: LEAVE, label: '退场' }], none: '在场' },
      { kind: 'pick', key: 'voice', label: '语音', options: (c) => plain(c.sounds.voice), none: '没有', hint: '下一句台词的配音' },
      TRANS,
      TRANS_SPEED,
    ],
    example: '[栞 微笑 居中 跳一下]',
    insert: (c) => {
      const ch = c.project.characters[0]
      return ch ? `[${ch.name} ${ch.defaultFace} 居中]` : ''
    },
    describe: (t) => joined(...t.attrs.filter((a) => a.value === null).map((a) => a.name), attr(t, 'trans'), attr(t, 'voice') && '有语音'),
  },
  {
    id: 'initscene',
    group: 'picture',
    title: '清空画面',
    names: ['initscene'],
    summary: '把上一章留下的人物、背景和音乐全部清掉，从空画面开始。',
    detail: '每一章开头软件已经替你写好了，在“高级”的源码里能看到。中途想全部清掉时再插入。',
    params: [],
    example: '[initscene]',
  },
  {
    id: 'bg',
    group: 'picture',
    title: '背景',
    names: [],
    match: (t, c) => !!backgroundOf(t, c),
    summary: '换到某个地点，还能指定时间和切换效果。',
    detail: '没有准备黄昏、夜晚的图时，会用白天的图自动调色。',
    params: [{ kind: 'bare', label: '时间', options: () => named(TIMES), none: '不变' }, TRANS, TRANS_SPEED],
    example: '[教室 黄昏 trans="圆形收拢"]',
    insert: (c) => (c.project.backgrounds[0] ? `[${c.project.backgrounds[0].name} 白天 trans="淡化"]` : ''),
    describe: (t) => joined(...t.attrs.filter((a) => a.value === null).map((a) => a.name), attr(t, 'trans')),
  },
  {
    id: 'evhide',
    group: 'picture',
    title: '收起 CG',
    names: ['ev'],
    match: (t) => t.name === 'ev' && attr(t, 'hide') !== undefined,
    summary: 'CG 看完了，回到背景和立绘。',
    params: [TRANS, TRANS_SPEED],
    example: '[ev hide trans="淡化"]',
    describe: (t) => attr(t, 'trans') ?? '',
  },
  {
    id: 'ev',
    group: 'picture',
    title: 'CG',
    names: ['ev'],
    summary: '显示一张占满画面的 CG，玩家看过后会收进 CG 鉴赏。',
    params: [{ kind: 'pick', key: 'file', label: '图片', options: (c) => plain(c.project.pictures.map((p) => p.name)) }, TRANS, TRANS_SPEED],
    example: '[ev file="夕阳下" trans="淡化"]',
    insert: (c) => (c.project.pictures[0] ? `[ev file="${c.project.pictures[0].name}" trans="淡化"]` : ''),
    describe: (t) => joined(attr(t, 'file'), attr(t, 'trans')),
  },
  { id: 'quake', group: 'camera', title: '画面震动', names: ['画面震动'], summary: '整个画面猛烈抖一下，适合撞击、爆炸。', params: [], example: '[画面震动]' },
  { id: 'thud', group: 'camera', title: '重重一震', names: ['重重一震'], summary: '画面往下一沉再弹回来，适合摔倒、关门。', params: [], example: '[重重一震]' },
  { id: 'rumble', group: 'camera', title: '持续晃动', names: ['持续晃动'], summary: '轻轻晃两秒，适合地震、电车。', params: [], example: '[持续晃动]' },
  {
    id: 'closeup',
    group: 'camera',
    title: '镜头推近',
    names: ['镜头推近'],
    summary: '镜头凑近人物，突出这一句话。',
    detail: '用完记得接“镜头复位”。x 和 y 是镜头中心，0 是画面正中。',
    params: [
      { kind: 'amount', key: 'zoom', label: '推多近', base: 140, steps: [['一点', 120], ['正常', 140], ['很近', 180]] },
      { kind: 'amount', key: 'x', label: '对准', base: 0, steps: [['左边', -480], ['中间', 0], ['右边', 480]] },
      speed(500),
    ],
    example: '[镜头推近 zoom=140]',
    insert: () => '[镜头推近]',
  },
  {
    id: 'pan',
    group: 'camera',
    title: '镜头平移',
    names: ['镜头平移'],
    summary: '放大画面后慢慢移动，适合扫过风景或 CG。',
    params: [
      { kind: 'amount', key: 'x', label: '左右', base: 0, steps: [['左边', -200], ['中间', 0], ['右边', 200]] },
      { kind: 'amount', key: 'y', label: '上下', base: 0, steps: [['上边', -100], ['中间', 0], ['下边', 100]] },
      { kind: 'amount', key: 'zoom', label: '放大', base: 125, steps: [['一点', 115], ['正常', 125], ['很多', 150]] },
      speed(1500),
    ],
    example: '[镜头平移 x=200 time=3000]',
  },
  { id: 'closeupend', group: 'camera', title: '镜头复位', names: ['镜头复位'], summary: '镜头回到正常位置。', params: [speed(500)], example: '[镜头复位]' },
  { id: 'dim', group: 'camera', title: '画面变暗', names: ['画面变暗'], summary: '压暗整个画面，适合回忆、沉重的时刻。', params: [{ kind: 'amount', key: 'opacity', label: '多暗', base: 110, steps: [['微暗', 60], ['正常', 110], ['很暗', 180]] }], example: '[画面变暗]' },
  { id: 'whiten', group: 'camera', title: '画面变白', names: ['画面变白'], summary: '画面蒙上一层白，适合梦境、恍惚。', params: [{ kind: 'amount', key: 'opacity', label: '多白', base: 140, steps: [['微白', 80], ['正常', 140], ['很白', 200]] }], example: '[画面变白]' },
  { id: 'undim', group: 'camera', title: '画面恢复', names: ['画面恢复'], summary: '取消变暗或变白。', params: [], example: '[画面恢复]' },
  { id: 'flash', group: 'camera', title: '闪白', names: ['闪白'], summary: '白光一闪，适合惊讶、快门、闪电。', params: [speed(400)], example: '[闪白]' },
  { id: 'flashred', group: 'camera', title: '闪红', names: ['闪红'], summary: '红光一闪，适合受伤、危险。', params: [speed(400)], example: '[闪红]' },
  { id: 'memory', group: 'camera', title: '回忆开始', names: ['回忆开始'], summary: '画面和对话框变成回忆的色调。', params: [speed(1000)], example: '[回忆开始]', closing: '[回忆结束]' },
  { id: 'memoryend', group: 'camera', title: '回忆结束', names: ['回忆结束'], summary: '从回忆回到现在。', params: [speed(1000)], example: '[回忆结束]' },
  { id: 'letterbox', group: 'camera', title: '宽银幕开始', names: ['宽银幕开始'], summary: '上下出现黑边，像电影一样。', params: [speed(600)], example: '[宽银幕开始]', closing: '[宽银幕结束]' },
  { id: 'letterboxend', group: 'camera', title: '宽银幕结束', names: ['宽银幕结束'], summary: '收起黑边。', params: [speed(600)], example: '[宽银幕结束]' },
  { id: 'glitch', group: 'camera', title: '画面故障', names: ['画面故障'], summary: '像坏掉的电视一样错位闪烁。', params: [{ kind: 'amount', key: 'strength', label: '强弱', base: 70, steps: [['弱', 35], ['正常', 70], ['强', 100]] }, speed(300)], example: '[画面故障]' },
  {
    id: 'bgmstop',
    group: 'sound',
    title: '停止音乐',
    names: ['bgm'],
    match: (t) => t.name === 'bgm' && attr(t, 'stop') !== undefined,
    summary: '背景音乐慢慢淡出后停下。',
    params: [{ kind: 'amount', key: 'stop', label: '淡出', base: 0, steps: [['马上停', 0], ['一秒', 1000], ['三秒', 3000]] }],
    example: '[bgm stop=1000]',
    describe: () => '',
  },
  {
    id: 'bgm',
    group: 'sound',
    title: '音乐',
    names: ['bgm'],
    summary: '循环播放背景音乐，直到换下一首或停止。',
    params: [{ kind: 'pick', key: 'play', label: '曲子', options: (c) => plain(c.sounds.bgm) }],
    example: '[bgm play="日常"]',
    insert: (c) => (c.sounds.bgm[0] ? `[bgm play="${c.sounds.bgm[0]}"]` : ''),
    describe: (t) => attr(t, 'play') ?? '',
  },
  { id: 'sestop', group: 'sound', title: '停止音效', names: ['allse'], summary: '让还在响的音效停下，主要用来结束循环音效。', params: [], example: '[allse stop]' },
  {
    id: 'se',
    group: 'sound',
    title: '音效',
    names: ['se'],
    summary: '播放一次音效，比如门铃、脚步声。',
    params: [
      { kind: 'pick', key: 'play', label: '声音', options: (c) => plain(c.sounds.se) },
      { kind: 'switch', key: 'loop', on: '1', label: '一直循环' },
    ],
    example: '[se play="门铃"]',
    insert: (c) => (c.sounds.se[0] ? `[se play="${c.sounds.se[0]}"]` : ''),
    describe: (t) => joined(attr(t, 'play'), attr(t, 'loop') && '循环'),
  },
  { id: 'big', group: 'text', title: '大字', names: ['大字'], inline: true, closing: '[正常字]', summary: '放大文字，强调或大喊。', params: [{ kind: 'amount', key: 'size', label: '多大', base: 64, steps: [['稍大', 52], ['正常', 64], ['巨大', 90]] }], example: '【栞】我[大字]不要[正常字]！' },
  { id: 'small', group: 'text', title: '小字', names: ['小字'], inline: true, closing: '[正常字]', summary: '缩小文字，小声嘀咕。', params: [{ kind: 'amount', key: 'size', label: '多小', base: 28, steps: [['稍小', 32], ['正常', 28], ['很小', 22]] }], example: '[小字]（才不是呢）[正常字]' },
  { id: 'red', group: 'text', title: '红字', names: ['红字'], inline: true, closing: '[正常字]', summary: '红色文字，危险或关键词。', params: [], example: '那天晚上，[红字]谁也没有回来[正常字]。' },
  { id: 'gold', group: 'text', title: '金字', names: ['金字'], inline: true, closing: '[正常字]', summary: '金色文字，重要的名字或线索。', params: [], example: '钥匙在[金字]旧钟楼[正常字]。' },
  { id: 'shake', group: 'text', title: '抖字', names: ['抖字'], inline: true, closing: '[正常字]', summary: '文字不停发抖，害怕或愤怒。', params: [{ kind: 'amount', key: 'animsize', label: '强弱', base: 4, steps: [['弱', 2], ['正常', 4], ['强', 8]] }], example: '[抖字]别、别过来！[正常字]' },
  { id: 'wave', group: 'text', title: '波浪字', names: ['波浪字'], inline: true, closing: '[正常字]', summary: '文字上下起伏，唱歌或得意。', params: [], example: '[波浪字]啦啦啦～[正常字]' },
  { id: 'pulse', group: 'text', title: '心跳字', names: ['心跳字'], inline: true, closing: '[正常字]', summary: '文字一涨一缩，像心跳。', params: [], example: '[心跳字]扑通、扑通[正常字]' },
  { id: 'rainbow', group: 'text', title: '彩虹字', names: ['彩虹字'], inline: true, closing: '[正常字]', summary: '文字颜色流动变化。', params: [], example: '[彩虹字]恭喜！[正常字]' },
  { id: 'rise', group: 'text', title: '浮现字', names: ['浮现字'], inline: true, closing: '[正常字]', summary: '文字从下往上浮出来。', params: [], example: '[浮现字]好久不见。[正常字]' },
  { id: 'drop', group: 'text', title: '掉落字', names: ['掉落字'], inline: true, closing: '[正常字]', summary: '文字一个个掉下来。', params: [], example: '[掉落字]咚、咚、咚。[正常字]' },
  { id: 'slow', group: 'text', title: '慢慢说', names: ['慢慢说'], inline: true, closing: '[正常字]', summary: '一个字一个字慢慢显示。', params: [], example: '[慢慢说]我……喜欢你。[正常字]' },
  { id: 'fast', group: 'text', title: '飞快说', names: ['飞快说'], inline: true, closing: '[正常字]', summary: '文字飞快显示，慌张或念咒。', params: [], example: '[飞快说]对不起对不起对不起[正常字]' },
  { id: 'reset', group: 'text', title: '正常字', names: ['正常字'], inline: true, summary: '结束前面的文字效果。', params: [], example: '[正常字]' },
  { id: 'pause', group: 'text', title: '停顿', names: ['停顿'], inline: true, summary: '一句话说到一半停一下。', params: [{ kind: 'amount', key: 'time', label: '多久', base: 500, steps: [['很短', 250], ['正常', 500], ['很久', 1200]] }], example: '其实，[停顿]我早就知道了。', insert: () => '[停顿]' },
  { id: 'ruby', group: 'text', title: '注音', names: ['ruby'], inline: true, summary: '在后面一个字的上方加小字，标读音或别的含义。', params: [{ kind: 'text', key: 'text', label: '小字', placeholder: '读音' }], example: '[ruby text="kè"]刻意为之', describe: (t) => attr(t, 'text') ?? '' },
  { id: 'click', group: 'text', title: '等点击', names: ['l'], inline: true, summary: '一句话说到一半，等玩家点一下再继续。', params: [], example: '等等，[l]你说什么？', insert: () => '[l]' },
  { id: 'br', group: 'text', title: '换行', names: ['r'], inline: true, summary: '在对话框里另起一行。', params: [], example: '第一行[r]第二行', insert: () => '[r]' },
  {
    id: 'boxfull',
    group: 'text',
    title: '对话框铺满',
    names: ['对话框铺满'],
    summary: '对话框盖满整个画面，一句句往下排，适合大段独白、信件、回忆。',
    detail: '写满一页会自动翻页，想提前翻页就插入“翻页”。用“对话框下方”换回来；到了下一个场景会自动换回下方，下一个场景也要铺满就在开头再插入一次。',
    params: [],
    example: '[对话框铺满]',
    closing: '[对话框下方]',
  },
  { id: 'boxbottom', group: 'text', title: '对话框下方', names: ['对话框下方'], summary: '对话框回到画面下方三分之一，每句单独一页。场景开头本来就是这样。', params: [], example: '[对话框下方]' },
  { id: 'newpage', group: 'text', title: '翻页', names: ['翻页'], summary: '对话框铺满时，从这里起换新的一页。对话框在下方时每句自动换页，不用插入。', params: [], example: '[翻页]' },
  { id: 'wait', group: 'story', title: '等待', names: ['wait'], summary: '什么也不做，停一会儿再继续。', params: [{ kind: 'amount', key: 'time', label: '多久', base: 1000, steps: [['半秒', 500], ['一秒', 1000], ['三秒', 3000]] }], example: '[wait time=1000]' },
  { id: 'msgoff', group: 'story', title: '收起对话框', names: ['msgoff'], summary: '藏起对话框，让玩家看清画面。下一句台词会自动把它带回来。', params: [], example: '[msgoff]' },
  {
    id: 'choice',
    group: 'story',
    title: '选项',
    names: ['seladd', 'select'],
    summary: '让玩家做选择，每个选项通往不同的场景。',
    detail: '每个选项都要有去处（target）。选项后面不能再写东西，因为玩家选完就离开这个场景了。选项不能放在“如果”里；要有条件地出现，请给单个选项写 eval 条件。exp 是选中后执行的数值变化。',
    params: [],
    example: '[seladd text="一起走" target=*s_7f3a exp="f.栞好感 += 1"]\n[seladd text="再待会儿" target=*s_81bc]\n[select]',
  },
  {
    id: 'jump',
    group: 'story',
    title: '去别的场景',
    names: ['jump'],
    summary: '跳到另一个场景接着演。',
    detail: '写上 cond 就只在条件成立时才跳。跳到别的章节时，要跳到那一章的第一个场景。',
    params: [{ kind: 'scene', label: '去哪' }, { kind: 'cond', key: 'cond', label: '条件' }],
    example: '[jump target=*s_7f3a]',
    insert: () => '[jump]',
  },
  {
    id: 'set',
    group: 'story',
    title: '改数值',
    names: ['eval'],
    summary: '增减好感度，或者记下发生过的事。',
    params: [{ kind: 'set', label: '改什么' }],
    example: '[eval exp="f.栞好感 += 1"]',
    insert: (c) => {
      const v = c.project.values[0]
      return v ? `[eval exp="f.${v.name} ${v.kind === 'flag' ? '= true' : '+= 1'}"]` : ''
    },
  },
  {
    id: 'if',
    group: 'story',
    title: '如果',
    names: ['if'],
    summary: '条件成立才演中间这一段。',
    detail: '一定要用“结束如果”收尾，中间可以加“否则”。',
    params: [{ kind: 'cond', key: 'exp', label: '条件' }],
    example: '[if exp="f.栞好感 >= 3"]\n【栞】早上好！\n[else]\n【栞】……早。\n[endif]',
    insert: (c) => {
      const v = c.project.values[0]
      return `[if exp="${v ? (v.kind === 'flag' ? `f.${v.name}` : `f.${v.name} >= 1`) : 'true'}"]\n[else]\n[endif]`
    },
  },
  { id: 'elsif', group: 'story', title: '又或者如果', names: ['elsif'], summary: '前面的条件不成立时，再看这个条件。', params: [{ kind: 'cond', key: 'exp', label: '条件' }], example: '[elsif exp="f.栞好感 >= 1"]' },
  { id: 'else', group: 'story', title: '否则', names: ['else'], summary: '前面的条件都不成立时演这一段。', params: [], example: '[else]' },
  { id: 'endif', group: 'story', title: '结束如果', names: ['endif'], summary: '“如果”到这里为止。', params: [], example: '[endif]' },
  { id: 'ending', group: 'story', title: '结束作品', names: ['结束作品'], summary: '一条线走完，淡出并回到标题画面。', detail: 'name 是结局的名字，记下玩家到过哪些结局。', params: [{ kind: 'text', key: 'name', label: '结局名', placeholder: '可以不写' }], example: '[结束作品 name="一起回家"]', insert: () => '[结束作品]', describe: (t) => attr(t, 'name') ?? '' },
  { id: 'macro', group: 'deep', title: '自定义指令', names: ['macro', 'endmacro'], summary: '把常用的一串指令打包成一个新指令。', detail: '写在作品的 custom_macro.ks 里，全部剧本都能用。%x|0 表示取参数 x，没写就用 0。', params: [], example: '[macro name=登场][%who 微笑 居中][se play=%se|门铃][endmacro]' },
  { id: 'iscript', group: 'deep', title: '脚本', names: ['iscript', 'endscript'], summary: '直接写 TJS 代码。', detail: 'f.名字 是跟着存档走的数值，sf.名字 是所有存档共用的数值。', params: [], example: '[iscript]\nf.栞好感 = Math.min(f.栞好感, 10);\n[endscript]' },
  { id: 'layer', group: 'deep', title: '自由图层', names: ['newlay'], summary: '把任意图片叠到画面上，可以指定位置和大小。', detail: 'level 越大越靠前。之后用图层名当指令名来移动或删除它。', params: [], example: '[newlay name=信 file=夕阳下 level=6 xpos=0 ypos=0 zoom=50 trans=normal time=500]\n[信 delete trans=normal time=500]' },
  { id: 'trans', group: 'deep', title: '合并变化', names: ['begintrans', 'endtrans'], summary: '把中间的几个变化合成一次转场，一起变过去。', params: [], example: '[begintrans]\n[教室 夜晚]\n[栞 难过 居中]\n[endtrans trans="云雾"]' },
]

/** 给人看的顺序：同一类放在一起，收尾用的（收起、停止）排在后面。查找仍按 ENTRIES 的顺序。 */
const LATE = ['initscene', 'evhide', 'bgmstop', 'sestop']
const rank = (e: Entry) => Object.keys(GROUPS).indexOf(e.group) * 10 + (LATE.includes(e.id) ? 1 : 0)
export const LISTED: Entry[] = ENTRIES.toSorted((a, b) => rank(a) - rank(b))

/** 语法手册里一条指令的参数表：[参数, 说明]。 */
export function paramRows(e: Entry): [string, string][] {
  if (e.id === 'char')
    return [['表情', '角色自己的表情名'], ['位置', POSITIONS.map((x) => x.name).join(' ')], ['远近', DISTANCES.map((x) => x.name).join(' ')], ['动作', ACTIONS.map((x) => x.name).join(' ')], ['退场', LEAVE], ['trans', '变化方式'], ['time', '用时，毫秒'], ['voice', '下一句的语音文件名']]
  if (e.id === 'bg') return [['时间', TIMES.map((x) => x.name).join(' ')], ['trans', TRANSITIONS.map((x) => x.name).join(' ')], ['time', '用时，毫秒']]
  if (e.id === 'choice') return [['text', '选项文字'], ['target', '去哪个场景'], ['storage', '去别的章节时写文件名'], ['exp', '选中后执行，如 f.栞好感 += 1'], ['eval', '出现的条件，如 f.栞好感 >= 3']]
  if (e.id === 'jump') return [['target', '场景编号，带星号'], ['storage', '别的章节的文件名'], ['cond', '条件成立才跳']]
  return e.params.flatMap((p): [string, string][] => {
    if (p.kind === 'set') return [['exp', '要执行的式子，如 f.栞好感 += 1']]
    if (p.kind === 'cond') return [[p.key, '条件，如 f.栞好感 >= 3']]
    if (p.kind === 'speed') return [['time', `用时，毫秒，平时是 ${p.base({ name: '', attrs: [] })}`]]
    if (p.kind === 'amount') return [[p.key, `${p.label}：${p.steps.map((s) => `${s[0]} ${s[1]}`).join('，')}`]]
    if (p.kind === 'pick' || p.kind === 'text' || p.kind === 'switch') return [[p.key, p.label]]
    return []
  })
}

export const findEntry = (tag: Tag, ctx: Ctx): Entry | undefined =>
  ENTRIES.find((e) => (e.match ? e.match(tag, ctx) : e.names.includes(tag.name)))

/** 标签在界面上的叫法。 */
export function tagTitle(tag: Tag, ctx: Ctx): string {
  const e = findEntry(tag, ctx)
  return !e || e.id === 'char' || e.id === 'bg' ? tag.name : e.title
}

/** 标签在卡片上的说明。 */
export function tagText(tag: Tag, ctx: Ctx): string {
  const e = findEntry(tag, ctx)
  if (e?.id === 'set') return setText(attr(tag, 'exp') ?? '')
  if (e?.id === 'if' || e?.id === 'elsif') return condText(attr(tag, 'exp') ?? '', ctx)
  if (e?.id === 'jump') {
    const to = targetOf(tag, ctx)
    const c = attr(tag, 'cond')
    return `${to ? to.title : '还没选场景'}${c ? `（当${condText(c, ctx)}）` : ''}`
  }
  if (e?.describe) return e.describe(tag, ctx)
  if (e) {
    return joined(
      ...e.params.map((p) => {
        if (p.kind === 'speed') return stepLabel(speedSteps(p.base(tag)), attr(tag, p.key))
        if (p.kind === 'amount') return stepLabel(p.steps, attr(tag, p.key))
        return ''
      }),
    )
  }
  return tag.attrs.map((a) => (a.value === null ? a.name : `${a.name}=${a.value}`)).join(' ')
}
const stepLabel = (steps: [string, number][], v: string | undefined) => (v === undefined ? '' : (steps.find((s) => String(s[1]) === v)?.[0] ?? v))
export const speedSteps = (base: number): [string, number][] => [['快', Math.round(base / 2)], ['正常', base], ['慢', base * 2], ['很慢', base * 4]]

/** 同组互斥的名字：先去掉旧的，再在原位置放新的。 */
export function setBare(tag: Tag, group: string[], value: string | undefined): Tag {
  const at = tag.attrs.findIndex((a) => a.value === null && group.includes(a.name))
  const attrs = tag.attrs.filter((a) => !(a.value === null && group.includes(a.name)))
  if (value !== undefined) {
    // 新名字放在其他名字后面、名=值 前面，读起来顺
    const firstPair = attrs.findIndex((a) => a.value !== null)
    attrs.splice(at >= 0 ? Math.min(at, attrs.length) : firstPair < 0 ? attrs.length : firstPair, 0, { name: value, value: null })
  }
  return { ...tag, attrs }
}
export const getBare = bareIn

// ------------------------------------------------------------------ 跳转目标

export function targetOf(tag: Tag, ctx: Ctx): SceneInfo | undefined {
  const file = attr(tag, 'storage') || ctx.file
  const id = attr(tag, 'target')
  if (!attr(tag, 'storage') && !id) return undefined
  return ctx.scenes.find((s) => s.file === file && (id ? s.id === id : s.first))
}
export function withTarget(tag: Tag, to: { file: string; id: string } | null, file: string): Tag {
  const t = withAttr(tag, 'storage', to && to.file !== file ? to.file : undefined)
  return withAttr(t, 'target', to ? to.id : undefined)
}

// ------------------------------------------------------------------ 数值与条件

export interface SetExp {
  name: string
  op: '+=' | '-=' | '='
  value: string
}
const NAME = '[\\p{L}_][\\p{L}\\p{N}_]*'
export function parseSet(exp: string): SetExp | null {
  const m = new RegExp(`^\\s*f\\.(${NAME})\\s*(\\+=|-=|=)\\s*(-?\\d+(?:\\.\\d+)?|true|false)\\s*;?\\s*$`, 'u').exec(exp)
  return m ? { name: m[1], op: m[2] as SetExp['op'], value: m[3] } : null
}
export const printSet = (s: SetExp) => `f.${s.name} ${s.op} ${s.value}`
export function setText(exp: string): string {
  const s = parseSet(exp)
  if (!s) return exp || '还没设置'
  if (s.value === 'true') return `记下“${s.name}”`
  if (s.value === 'false') return `取消“${s.name}”`
  return s.op === '=' ? `${s.name} 变成 ${s.value}` : `${s.name} ${s.op[0]}${s.value}`
}

export interface CondExp {
  name: string
  op: '>=' | '<=' | '>' | '<' | '==' | '!=' | 'yes' | 'no'
  value: string
}
export const COND_OPS: Option[] = [
  { value: '>=', label: '至少' },
  { value: '<=', label: '最多' },
  { value: '>', label: '大于' },
  { value: '<', label: '小于' },
  { value: '==', label: '正好是' },
  { value: '!=', label: '不是' },
]
export function parseCond(exp: string): CondExp | null {
  const flag = new RegExp(`^\\s*(!?)\\s*f\\.(${NAME})\\s*$`, 'u').exec(exp)
  if (flag) return { name: flag[2], op: flag[1] ? 'no' : 'yes', value: '' }
  const m = new RegExp(`^\\s*f\\.(${NAME})\\s*(>=|<=|==|!=|>|<)\\s*(-?\\d+(?:\\.\\d+)?)\\s*$`, 'u').exec(exp)
  return m ? { name: m[1], op: m[2] as CondExp['op'], value: m[3] } : null
}
export const printCond = (c: CondExp) => (c.op === 'yes' ? `f.${c.name}` : c.op === 'no' ? `!f.${c.name}` : `f.${c.name} ${c.op} ${c.value}`)
export function condText(exp: string, _ctx?: Ctx): string {
  const c = parseCond(exp)
  if (!c) return exp === 'true' ? '还没设置条件' : exp || '还没设置条件'
  if (c.op === 'yes') return `已经“${c.name}”`
  if (c.op === 'no') return `还没“${c.name}”`
  return `${c.name}${COND_OPS.find((o) => o.value === c.op)!.label} ${c.value}`
}

/** 表达式里用到的作品数值。 */
export const valuesIn = (exp: string): string[] => [...exp.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_.])f\\.(${NAME})`, 'gu'))].map((m) => m[1])
