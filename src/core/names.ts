// 模板里预先登记的中文名字：位置、时间、动作、转场。界面和引擎配置都以这里为准。
import { ENGINE_NAMES } from './engine-names.ts'

export interface Named {
  name: string
  hint: string
}

export const POSITIONS: (Named & { tjs: string })[] = [
  { name: '居中', hint: '画面正中', tjs: '%[ "xpos" => int 0 ]' },
  { name: '靠左', hint: '左边', tjs: '%[ "xpos" => int -480 ]' },
  { name: '靠右', hint: '右边', tjs: '%[ "xpos" => int 480 ]' },
  { name: '中左', hint: '中间偏左', tjs: '%[ "xpos" => int -240 ]' },
  { name: '中右', hint: '中间偏右', tjs: '%[ "xpos" => int 240 ]' },
  { name: '最左', hint: '贴着左边缘', tjs: '%[ "xpos" => int -760 ]' },
  { name: '最右', hint: '贴着右边缘', tjs: '%[ "xpos" => int 760 ]' },
]
export const DISTANCES: (Named & { tjs: string })[] = [
  { name: '远处', hint: '站远一点，变小', tjs: '%[ "level" => int 0 ]' },
  { name: '平常距离', hint: '默认大小', tjs: '%[ "level" => int 1 ]' },
  { name: '近处', hint: '凑到镜头前，变大', tjs: '%[ "level" => int 2 ]' },
]
export const LEAVE = '退场'

/** 把作品名变成文件夹名。引擎读不了路径里带 & 的文件，换成全角的。 */
export const folderName = (title: string) => title.replaceAll('&', '＆').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/[. ]+$/, '').trim()

export const TIMES: (Named & { tjs: string })[] = [
  { name: '白天', hint: '原图颜色', tjs: '%[ "prefix" => "day" ]' },
  {
    name: '黄昏',
    hint: '染上暖橙色',
    tjs: '%[ "prefix" => "eve", "lightColor" => 0x78ff7828, "lightType" => ltPsHardLight, "charLightColor" => 0x90ff5a28, "charLightType" => ltPsSoftLight ]',
  },
  {
    name: '夜晚',
    hint: '染上深蓝色',
    tjs: '%[ "prefix" => "ngt", "lightColor" => 0xa0081048, "lightType" => ltPsHardLight, "brightness" => -16, "contrast" => -20, "charLightColor" => 0xb0283090, "charLightType" => ltPsSoftLight, "charBrightness" => -32, "charContrast" => -16 ]',
  },
]

const tri = (v: number, on: number, off: number) => `%[ handler:"TriangleAction", vibration:${v}, ontime:${on}, offtime:${off} ]`
const sin = (v: number, c: number) => `%[ handler:"SinAction", vibration:${v}, cycle:${c} ]`

export const ACTIONS: (Named & { tjs: string })[] = [
  { name: '点头', hint: '轻轻点一下头', tjs: `%[ "time" => 420, "top" => ${tri(28, 160, 260)} ]` },
  { name: '摇头', hint: '左右摇头', tjs: `%[ "time" => 900, "left" => ${sin(20, 300)} ]` },
  { name: '跳一下', hint: '高兴地跳', tjs: `%[ "time" => 420, "top" => ${tri(-54, 180, 240)} ]` },
  { name: '蹦跳', hint: '连着跳几下', tjs: `%[ "time" => 1200, "top" => ${tri(-26, 150, 150)} ]` },
  { name: '吓一跳', hint: '猛地一惊', tjs: `%[ "time" => 320, "top" => ${tri(-70, 110, 210)} ]` },
  { name: '发抖', hint: '害怕或发冷', tjs: '%[ "time" => 1500, "left" => %[ handler:"RandomAction", vibration:5, waittime:30 ] ]' },
  { name: '叹气', hint: '慢慢沉下去再回来', tjs: `%[ "time" => 1400, "top" => ${tri(22, 500, 900)}, "zoomy" => ${tri(-2, 500, 900)} ]` },
  { name: '捧腹', hint: '笑得直晃', tjs: `%[ "time" => 1000, "top" => ${sin(9, 180)} ]` },
  { name: '凑近', hint: '探身过来', tjs: `%[ "time" => 900, "zoom" => ${tri(7, 300, 600)} ]` },
  { name: '后退', hint: '往后退一步', tjs: `%[ "time" => 900, "zoom" => ${tri(-7, 300, 600)} ]` },
  { name: '垂头', hint: '失落地低下去', tjs: `%[ "time" => 1600, "top" => ${tri(60, 600, 1000)}, "zoomy" => ${tri(-3, 600, 1000)} ]` },
  { name: '歪头', hint: '疑惑', tjs: `%[ "time" => 1200, "rotate" => ${tri(8, 300, 900)} ]` },
  { name: '摇晃', hint: '站不稳', tjs: `%[ "time" => 1500, "rotate" => ${sin(4, 500)} ]` },
  { name: '跺脚', hint: '生气', tjs: `%[ "time" => 520, "top" => ${tri(16, 60, 200)} ]` },
]

/** 转场。rule 是随模板附带的渐变图。 */
export const TRANSITIONS: (Named & { tjs: string })[] = [
  { name: '淡化', hint: '最常用，慢慢变过去', tjs: '%[ "time" => 1000, "method" => "crossfade" ]' },
  { name: '直接切换', hint: '没有过渡', tjs: '%[ "time" => 0, "method" => void ]' },
  { name: '从左擦除', hint: '新画面从左边推进', tjs: '%[ "time" => 1000, "method" => "universal", "rule" => "rule_left", "vague" => 160 ]' },
  { name: '从右擦除', hint: '新画面从右边推进', tjs: '%[ "time" => 1000, "method" => "universal", "rule" => "rule_right", "vague" => 160 ]' },
  { name: '圆形展开', hint: '从中间圆形打开', tjs: '%[ "time" => 1000, "method" => "universal", "rule" => "rule_open", "vague" => 80 ]' },
  { name: '圆形收拢', hint: '从四周向中间合上', tjs: '%[ "time" => 1000, "method" => "universal", "rule" => "rule_close", "vague" => 80 ]' },
  { name: '百叶窗', hint: '一条条翻过去', tjs: '%[ "time" => 1000, "method" => "universal", "rule" => "rule_blind", "vague" => 40 ]' },
  { name: '云雾', hint: '像雾一样散开', tjs: '%[ "time" => 1500, "method" => "universal", "rule" => "rule_cloud", "vague" => 120 ]' },
  { name: '波浪扭曲', hint: '梦境、恍惚', tjs: '%[ "time" => 1500, "method" => "wave" ]' },
  { name: '水波', hint: '涟漪从中间荡开', tjs: '%[ "time" => 1500, "method" => "ripple" ]' },
  { name: '马赛克', hint: '变成方块再变回来', tjs: '%[ "time" => 1200, "method" => "mosaic" ]' },
  { name: '旋转放大', hint: '夸张的场面切换', tjs: '%[ "time" => 1000, "method" => "rotatezoom" ]' },
]
export const TRANSITION_DEFAULT_TIME: Record<string, number> = Object.fromEntries(
  TRANSITIONS.map((t) => [t.name, Number(/"time" => (\d+)/.exec(t.tjs)?.[1] ?? 1000)]),
)
export const DEFAULT_FACES = ['平静', '微笑', '生气', '难过', '惊讶', '害羞']

/** 角色、背景等的名字不能和这些重复，否则引擎分不清指的是什么。 */
export const RESERVED: Set<string> = new Set(
  [...POSITIONS, ...DISTANCES, ...TIMES, ...ACTIONS, ...TRANSITIONS].map((x) => x.name).concat(LEAVE, '画面震动', '重重一震', '持续晃动', '镜头推近', '镜头平移', '镜头复位', '画面变暗', '画面变白', '画面恢复', '闪白', '闪红', '回忆开始', '回忆结束', '宽银幕开始', '宽银幕结束', '画面故障', '对话框铺满', '对话框下方', '翻页', '大字', '小字', '红字', '金字', '抖字', '波浪字', '心跳字', '彩虹字', '浮现字', '掉落字', '慢慢说', '飞快说', '正常字', '停顿', '结束作品', 'ev', 'bg', 'bgm', 'se', 'env', 'char', 'stage', 'event'),
)

/** 脚本语言自己要用的词，写进算式会读错。 */
const SCRIPT_WORDS = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function getter global goto if import in incontextof infinity int instanceof invalidate isvalid nan new null octet prop property protected private public real return setter static string super switch synchronized this throw true try typeof var void volatile while with'.split(' '))

/** 数值的名字会写进条件和算式里，只能用文字、数字和下划线。 */
export function valueProblem(name: string, taken: Iterable<string> = []): string {
  if (name && !/^[\p{L}\p{N}_]+$/u.test(name)) return '数值的名字只能用文字、数字和下划线'
  if (SCRIPT_WORDS.has(name.toLowerCase())) return `“${name}”在算式里有别的意思，换一个吧`
  return plainProblem(name, taken)
}

/** 名字是不是和引擎的指令撞了。引擎不分大小写。 */
export const isCommand = (name: string) => RESERVED.has(name) || ENGINE_NAMES.has(name.toLowerCase())

/** 名字能不能用；能用返回空字符串，否则返回原因。 */
export function nameProblem(name: string, taken: Iterable<string> = []): string {
  return isCommand(name) ? `“${name}”是演出指令的名字，换一个吧` : plainProblem(name, taken)
}
function plainProblem(name: string, taken: Iterable<string>): string {
  if (!name.trim()) return '名字不能为空'
  if (/[\s=\[\]"'`【】\/|*;@&%<>:?\\.,]/.test(name)) return '名字里不能有空格和标点符号'
  if (/^\d/.test(name)) return '名字不能以数字开头'
  if (RESERVED.has(name)) return `“${name}”是演出指令的名字，换一个吧`
  for (const t of taken) if (t.toLowerCase() === name.toLowerCase()) return `已经有叫“${name}”的了`
  return ''
}
