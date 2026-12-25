// 作品设定的结构，以及由它生成的引擎配置文件。
import { layout } from './box.ts'
import { ACTIONS, DISTANCES, LEAVE, POSITIONS, TIMES, TRANSITIONS, DEFAULT_FACES } from './names.ts'

export interface Face {
  name: string
  /** 导入的原图，相对 originals/；没有就用占位剪影。 */
  original?: string
}
export interface Character {
  id: string
  name: string
  color: string
  faces: Face[]
  defaultFace: string
  /** 立绘大小，百分比。 */
  size: number
  /** 立绘上下位置，像素，向下为正。 */
  offsetY: number
}
export interface Background {
  id: string
  name: string
  color: string
  /** 各时间的原图；黄昏、夜晚没有图时由引擎把白天的图调色。 */
  originals: Partial<Record<'day' | 'eve' | 'ngt', string>>
}
export interface Picture {
  name: string
  original?: string
}
export interface Value {
  /** 变量名，也是界面上显示的名字，如“栞好感”。 */
  name: string
  kind: 'number' | 'flag'
  initial: number
}
export interface Chapter {
  file: string
  title: string
}
export interface ThemeSettings {
  /** plain 照 KAG3 不加修饰的样子，是默认；kagex 是引擎示例作品的外观；另两套是自绘的备选。 */
  id: 'plain' | 'kagex' | 'campus' | 'noir'
  accent: string
  /** 对话框底色的不透明度，百分比。 */
  windowOpacity: number
  fontSize: number
  showFace: boolean
  /** 标题画面底图：背景或 CG 的名字，空为主题自带图案。 */
  titlePicture: string
}
export interface Project {
  format: 1
  title: string
  author: string
  version: string
  saveId: string
  nextId: number
  chapters: Chapter[]
  characters: Character[]
  backgrounds: Background[]
  pictures: Picture[]
  values: Value[]
  theme: ThemeSettings
  titleBgm: string
  /** 作者说过不是人名的词，“纸条：……”照常当旁白，不再提醒。 */
  notNames?: string[]
  /** 游戏图标的原图，相对 originals/；空则自动画一个。 */
  icon?: string
}

/** 剧本文件名只能这样写。 */
export const CHAPTER = /^[\p{L}\p{N}_-]+\.ks$/u
const FILE = /^[^\\/:*?"<>|\x00-\x1f]+$/
/** 读作品设定。坏了、缺东西，或者里面的名字会指到作品文件夹外面，都返回 null。 */
export function parseProject(text: string): Project | null {
  let p: Project
  try {
    p = JSON.parse(text) as Project
  } catch {
    return null
  }
  const str = (...x: unknown[]) => x.every((v) => typeof v === 'string')
  const file = (x: unknown) => x === undefined || (typeof x === 'string' && FILE.test(x))
  const each = <T>(x: T[], ok: (v: T) => boolean) => Array.isArray(x) && x.every((v) => typeof v === 'object' && v !== null && ok(v))
  const color = (x: string) => /^#[0-9a-f]{6}$/i.test(x)
  const good =
    typeof p === 'object' && p !== null && p.format === 1 && str(p.title, p.author, p.version, p.saveId, p.titleBgm) && Number.isInteger(p.nextId) &&
    each(p.chapters, (c) => CHAPTER.test(c.file) && str(c.title)) && p.chapters.length > 0 &&
    each(p.characters, (c) => /^c\d+$/.test(c.id) && str(c.name, c.defaultFace) && color(c.color) && Number.isFinite(c.size) && Number.isFinite(c.offsetY) && each(c.faces, (f) => str(f.name) && file(f.original))) &&
    each(p.backgrounds, (b) => /^b\d+$/.test(b.id) && str(b.name) && color(b.color) && typeof b.originals === 'object' && b.originals !== null && Object.values(b.originals).every(file)) &&
    each(p.pictures, (c) => str(c.name) && file(c.name) && file(c.original)) &&
    each(p.values, (v) => str(v.name)) &&
    typeof p.theme === 'object' && p.theme !== null && p.theme.id in THEME_ACCENT && str(p.theme.titlePicture) && !/[\\/]/.test(p.theme.titlePicture) && color(p.theme.accent) &&
    file(p.icon)
  return good ? p : null
}
/** 还在用的原图。换掉、删掉的也留在 originals/ 里，好让撤销能找回来。 */
export const originalsOf = (p: Project): string[] => [...new Set([...p.characters.flatMap((c) => c.faces.map((f) => f.original)), ...p.backgrounds.flatMap((b) => Object.values(b.originals)), ...p.pictures.map((c) => c.original), p.icon].filter((x) => x !== undefined))]

export const THEME_ACCENT = { plain: '#5078ff', kagex: '#5025ff', campus: '#3b9fe0', noir: '#c8364b' } as const
// 角色的代表色，按加入的先后取用
const PALETTE = ['#e8704a', '#6fa8dc', '#8cc084', '#e0b04f', '#a68ad6', '#e2855e', '#5fb8b0', '#9aa5b1']
/** 每套主题对话框底色的不透明度，百分比。 */
export const THEME_OPACITY = { plain: 50, kagex: 100, campus: 88, noir: 88 } as const
export const paletteColor = (n: number) => PALETTE[n % PALETTE.length]

export function newProject(title: string): Project {
  const p: Project = {
    format: 1,
    title,
    author: '',
    version: '0.1.0',
    saveId: crypto.randomUUID(),
    nextId: 1,
    chapters: [{ file: 'ch1.ks', title: '第一章' }],
    characters: [],
    backgrounds: [],
    pictures: [],
    values: [],
    theme: { id: 'plain', accent: THEME_ACCENT.plain, windowOpacity: THEME_OPACITY.plain, fontSize: 39, showFace: false, titlePicture: '' },
    titleBgm: '',
  }
  return p
}

const id = (p: Project, prefix: string) => `${prefix}${String(p.nextId).padStart(2, '0')}`

export function addCharacter(p: Project, name: string): [Project, Character] {
  const c: Character = {
    id: id(p, 'c'),
    name,
    color: paletteColor(p.characters.length),
    faces: DEFAULT_FACES.map((f) => ({ name: f })),
    defaultFace: DEFAULT_FACES[0],
    size: 100,
    offsetY: 0,
  }
  return [{ ...p, nextId: p.nextId + 1, characters: [...p.characters, c] }, c]
}
/** 现成角色。它的立绘不能公开分发，所以只有本机自己生成的版本里才有，见 template-src/art/README.md。 */
export const SHIORI = '栞'
export function addShiori(p: Project, faces: Face[]): Project {
  const [next, c] = addCharacter(p, SHIORI)
  return { ...next, characters: next.characters.map((x) => (x === c ? { ...c, color: '#52658f', size: 104, offsetY: -50, faces, defaultFace: faces[0].name } : x)) }
}
export function addBackground(p: Project, name: string): [Project, Background] {
  const b: Background = { id: id(p, 'b'), name, color: paletteColor(p.backgrounds.length + 1), originals: {} }
  return [{ ...p, nextId: p.nextId + 1, backgrounds: [...p.backgrounds, b] }, b]
}

/** 占位背景连黄昏也有单独的图。换上自己的白天图以后，黄昏就跟着自己的图调色。 */
export const eveningHolder = (b: Background) => !b.originals.day && !b.originals.eve

/** 某个时间的背景该拿哪张图来画。没有那个时间的图时引擎会给白天的调色，tint 是要盖上去示意的颜色。 */
export function backdrop(b: Background, time?: string): { file: string; tint: '' | 'dusk' | 'night' } {
  if (time === '黄昏') return b.originals.eve || eveningHolder(b) ? { file: `${b.id}_eve`, tint: '' } : { file: `${b.id}_day`, tint: 'dusk' }
  if (time === '夜晚') return b.originals.ngt ? { file: `${b.id}_ngt`, tint: '' } : { file: `${b.id}_day`, tint: 'night' }
  return { file: `${b.id}_day`, tint: '' }
}

/** 角色和背景的名字在剧本里直接当指令用，所以两边不能重名。 */
export const takenNames = (p: Project, except = ''): string[] => [...p.characters, ...p.backgrounds].map((x) => x.name).filter((n) => n !== except)

/** 表情图的文件名：立绘文件按 编号_远近_表情序号 命名。 */
export const faceCode = (c: Character, face: string) => `f${String(c.faces.findIndex((f) => f.name === face) + 1).padStart(2, '0')}`

export type ImageTarget =
  | { kind: 'face'; character: string; face: string }
  | { kind: 'background'; background: string; time: 'day' | 'eve' | 'ngt' }
  | { kind: 'picture'; name: string }
  | { kind: 'icon' }
/** 给某处换上一张导入的原图。 */
export function setOriginal(p: Project, t: ImageTarget, original: string | undefined): Project {
  if (t.kind === 'icon') return { ...p, icon: original }
  if (t.kind === 'picture') return { ...p, pictures: p.pictures.map((x) => (x.name === t.name ? { ...x, original } : x)) }
  if (t.kind === 'background') return { ...p, backgrounds: p.backgrounds.map((x) => (x.id === t.background ? { ...x, originals: { ...x.originals, [t.time]: original } } : x)) }
  return { ...p, characters: p.characters.map((c) => (c.id === t.character ? { ...c, faces: c.faces.map((f) => (f.name === t.face ? { ...f, original } : f)) } : c)) }
}

// ------------------------------------------------------------------ 生成引擎配置

export const tjs = (v: unknown): string => {
  if (typeof v === 'string') return `"${v.replace(/[\\"]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n')}"`
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v)) return `[${v.map(tjs).join(', ')}]`
  if (v && typeof v === 'object') return `%[ ${Object.entries(v).map(([k, x]) => `${tjs(k)} => ${tjs(x)}`).join(', ')} ]`
  return String(v)
}

/** 引擎读剧本时把指令和属性的英文字母全变成小写，登记的名字也得是小写才对得上。交给引擎自己变，免得两边规则不同。 */
const key = (name: string) => (/^[^\p{Lu}\p{Lt}]*$/u.test(name) ? tjs(name) : `${tjs(name)}.toLowerCase()`)

export const GENERATED = '由 KR Creator 生成，手动修改会被覆盖。'

export function envinit(p: Project): string {
  const table = (rows: { name: string; tjs: string }[]) => rows.map((r) => `\t\t${tjs(r.name)} => ${r.tjs},`).join('\n')
  const chars = p.characters
    .map((c) => {
      const faces = `%[ ${c.faces.map((f) => `${key(f.name)} => ${tjs(faceCode(c, f.name))}`).join(', ')} ]`
      const def = c.faces.some((f) => f.name === c.defaultFace) ? c.defaultFace : (c.faces[0]?.name ?? '')
      return `\t\t${key(c.name)} => %[
\t\t\t"poses" => %[ "站立" => %[ "image" => "${c.id}_LEVEL_FACE", "dresses" => %[ "默认" => "0" ], "defaultDress" => "默认", "faces" => ${faces}, "defaultFace" => ${key(def)} ] ],
\t\t\t"defaultPose" => "站立", "voiceName" => "voice0",
\t\t\t"faceCrop" => %[ "level" => "0", "left" => 420, "top" => 40, "width" => 360, "height" => 360 ],
\t\t],`
    })
    .join('\n')
  const stages = p.backgrounds.map((b) => `\t\t${key(b.name)} => %[ "image" => "${b.id}_TIME" ],`).join('\n')
  return `// ${GENERATED}自己的设定写在 custom_world.tjs。
(function() {
\tvar env = Scripts.evalStorage("envbase.tjs");
\tvar add = %[
\t"positions" => %[
${table([...POSITIONS, ...DISTANCES, { name: LEAVE, tjs: '%[ "disp" => KAGEnvImage.CLEAR ]' }])}
\t],
\t"times" => %[
${table(TIMES)}
\t],
\t"actions" => %[
${table(ACTIONS)}
\t],
\t"transitions" => %[
${table(TRANSITIONS)}
\t],
\t"characters" => %[
${chars}
\t],
\t"stages" => %[
${stages}
\t],
\t];
\tvar more = [ add, Scripts.evalStorage("custom_world.tjs") ];
\tfor (var i = 0; i < more.count; i++) {
\t\tvar keys = [];
\t\tkeys.assign(more[i]);
\t\tfor (var j = 0; j < keys.count; j += 2) {
\t\t\tif (env[keys[j]] !== void && keys[j + 1] instanceof "Dictionary") (Dictionary.assign incontextof env[keys[j]])(keys[j + 1], false);
\t\t\telse env[keys[j]] = keys[j + 1];
\t\t}
\t}
\tenv.defaultTime = "白天";
\treturn env;
})()
`
}

export const settingsTjs = (p: Project): string =>
  `// ${GENERATED}\n${tjs({ title: p.title, titleBgm: p.titleBgm, startStorage: p.chapters[0]?.file ?? 'ch1.ks', showFace: p.theme.showFace, ...layout(p.theme.id) })}\n`

/** 游戏开始时把所有数值设成初始值。 */
export const valuesKs = (p: Project): string =>
  `; ${GENERATED}\n${p.values.map((v) => `[eval exp="f.${v.name} = ${v.kind === 'flag' ? (v.initial ? 'true' : 'false') : Number(v.initial) || 0}"]\n`).join('')}[return]\n`

export function configTjs(old: string, p: Project): string {
  return old
    .replace(/^;System\.title = .*$/m, () => `;System.title = ${tjs(p.title)};`)
    .replace(/^;defaultFontSize = \d+;/m, () => `;defaultFontSize = ${Math.min(80, Math.max(20, Math.round(p.theme.fontSize)))};`)
    .replace(/^;defaultBold = \w+;/m, () => `;defaultBold = ${p.theme.id !== 'plain'};`)
    .replace(/^;defaultLineSpacing = \d+;/m, () => `;defaultLineSpacing = ${p.theme.id === 'plain' ? 14 : 5};`)
    .replace(/^;saveDataID = .*$/m, () => `;saveDataID = "${p.saveId}";`)
}

/** 新作品的开场是空的。头尾这两条在稿纸上不露出来，见 stage.ts。 */
export const firstChapterText = (id1: string): string => `${id1}|开场\r\n[initscene]\r\n[结束作品]\r\n`
