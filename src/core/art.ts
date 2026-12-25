// 占位图和界面主题的矢量图。
import { plainSkin, type Sizes } from './plain.ts'
import type { ThemeSettings } from './project.ts'

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export const FONT = `font-family="Noto Sans SC Medium, Noto Sans SC"`
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
/** t<0 变暗，t>0 变亮，范围 -1 到 1。 */
export const shade = (h: string, t: number) =>
  '#' + rgb(h).map((v) => Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t).toString(16).padStart(2, '0')).join('')
export const blend = (a: string, b: string, t: number) =>
  '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')

/** 能放进宽度 w 的字号。 */
export const fit = (text: string, w: number, max: number) => {
  const units = [...text].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.56 : 1), 0) || 1
  return Math.min(max, Math.floor(w / units))
}

// ------------------------------------------------------------------ 占位图：有现成的图就用图，没有就是一块灰底，都挂上名牌

/** 占位背景和 CG，1920×1080。 */
export const sceneHolder = (image: string | undefined, text: string, fill: string, plain: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1920" height="1080">${image ? `<image width="1920" height="1080" preserveAspectRatio="xMidYMid slice" xlink:href="${image}"/>` : `<rect width="1920" height="1080" fill="${fill}"/>`}
${tag(1920, text, -60, 70, 36, plain)}</svg>`
/** 占位立绘，1200×1620。名牌挂在头顶上，不会被对话框挡住。 */
export const roleHolder = (image: string | undefined, text: string, color: string, plain: boolean): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="1620">${image ? `<image x="204" y="50" width="793" height="1220" xlink:href="${image}"/>` : `<rect x="410" y="56" width="380" height="1214" fill="${blend(color, '#8a8a8a', 0.72)}"/>`}${tag(1200, text, 'center', 0, 23, plain)}</svg>`

/** 名牌。x 为负时从右边量。 */
function tag(w: number, text: string, x: number | 'center', y: number, size: number, plain: boolean): string {
  const units = [...text].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 0.56 : 1), 0)
  const bw = units * size + size * 1.2
  const bh = size * 1.7
  if (x === 'center') x = (w - bw) / 2
  else if (x < 0) x += w - bw
  return `${plain ? `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" fill="#000"/>` : `<rect x="${x + 6}" y="${y + 6}" width="${bw}" height="${bh}" rx="10" fill="#010062"/><rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="10" fill="#5025ff" stroke="#fff" stroke-width="4"/>`}
<text x="${x + bw / 2}" y="${y + bh / 2 + size * 0.36}" text-anchor="middle" font-size="${size}" ${FONT} fill="#fff">${esc(text)}</text>`
}

// ------------------------------------------------------------------ 转场用的渐变图

export function ruleSvg(kind: string): string {
  const wrap = (inner: string, defs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><defs>${defs}</defs>${inner}</svg>`
  const grad = (attrs: string, a: string, b: string) => `<linearGradient id="g" ${attrs}><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
  const box = '<rect width="1920" height="1080" fill="url(#g)"/>'
  const radial = (a: string, b: string) => `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="960" cy="540" r="1102"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`
  switch (kind) {
    case 'rule_left':
      return wrap(box, grad('x1="0" x2="1" y1="0" y2="0"', '#000', '#fff'))
    case 'rule_right':
      return wrap(box, grad('x1="0" x2="1" y1="0" y2="0"', '#fff', '#000'))
    case 'rule_open':
      return wrap(box, radial('#000', '#fff'))
    case 'rule_close':
      return wrap(box, radial('#fff', '#000'))
    case 'rule_blind':
      return wrap(Array.from({ length: 12 }, (_, i) => `<rect x="${i * 160}" width="160" height="1080" fill="url(#g)"/>`).join(''), grad('x1="0" x2="1" y1="0" y2="0"', '#000', '#fff'))
    default:
      return wrap('<rect width="1920" height="1080" filter="url(#n)"/>', `<filter id="n" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.0035" numOctaves="4" seed="7"/><feColorMatrix type="matrix" values="1.9 0 0 0 -0.45 1.9 0 0 0 -0.45 1.9 0 0 0 -0.45 0 0 0 0 1"/></filter>`)
  }
}
export const RULES = ['rule_left', 'rule_right', 'rule_open', 'rule_close', 'rule_blind', 'rule_cloud']

// ------------------------------------------------------------------ 界面主题

export interface Skin {
  /** 新画的图：文件名 → SVG。 */
  svgs: Record<string, string>
  /** 按钮、图标和代码里颜色的换色表：[示例原色, 新颜色]，按明暗单调变化。null 表示保持原样。 */
  stops: [[number, number, number], string][] | null
  /** 大面板的换色表；深色主题在这里把浅底换成深底。 */
  panel: [[number, number, number], string][] | null
  /** 脚本里写死的颜色怎么换；没有就按 stops 换示例的紫色系。 */
  code?: (file: string, src: string) => string
}

const TITLE_BUTTONS = { start: '开始游戏', continue: '继续游戏', extra: '特典', config: '设置', exit: '退出' }

/** 占位用的图，已转成 data: 地址。公开的源码和安装包里不带，所以每一张都可能没有。 */
export interface OriginalArt {
  /** 教室，白天。 */
  background?: string
  /** 栞的两张立绘，都是 832×1280。 */
  roles: string[]
}

/** 原版外观：界面图原样使用，标题画面照原版构图，把作品名写成原版标志的样子。 */
function kagexSkin(theme: ThemeSettings, title: string, titleArt: string | null, art: OriginalArt): Skin {
  const a = theme.accent
  const original = a.toLowerCase() === '#5025ff'
  const pale = original ? '#f3f0ff' : blend(a, '#ffffff', 0.93)
  const lav = original ? '#a690ff' : blend(a, '#ffffff', 0.45)
  const size = fit(title, 1060, 170)
  const at = (x: number, y: number, fill: string) =>
    `<text x="${x}" y="${y}" font-size="${size}" letter-spacing="${size * 0.02}" font-family="Noto Sans SC Black" font-weight="900" fill="${fill}" stroke="${a}" stroke-width="${size * 0.11}" stroke-linejoin="round" paint-order="stroke">${esc(title)}</text>`
  const picture = titleArt
    ? `<image width="1920" height="1080" xlink:href="${titleArt}"/>`
    : `<rect width="1920" height="1080" fill="${lav}"/>${art.background ? `<image width="1920" height="1080" xlink:href="${art.background}"/>` : ''}${art.roles[0] ? `<image x="1060" y="20" width="832" height="1280" xlink:href="${art.roles[0]}"/>` : ''}`
  const svgs = {
    title: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1920" height="1080"><defs>
<linearGradient id="wash">${[0, 0.25, 0.5, 0.75, 1].map((t) => `<stop offset="${t}" stop-color="${pale}" stop-opacity="${(0.96 * (1 - t * t * (3 - 2 * t))).toFixed(3)}"/>`).join('')}</linearGradient>
<linearGradient id="fade"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
<pattern id="dots" width="36" height="72" patternUnits="userSpaceOnUse"><g fill="${lav}" fill-opacity=".36"><circle cx="18" cy="18" r="2.2"/><circle cx="0" cy="54" r="2.2"/><circle cx="36" cy="54" r="2.2"/></g></pattern>
<mask id="m"><rect width="1240" height="1080" fill="url(#fade)"/></mask></defs>
${picture}<rect width="1240" height="1080" fill="url(#wash)"/><rect width="1240" height="1080" fill="url(#dots)" mask="url(#m)"/>
${at(150 + size * 0.07, 340 + size * 0.07, a)}${at(150, 340, '#ffffff')}</svg>`,
  }
  const stops: Skin['stops'] | null = original
    ? null
    : [
        [[0, 0, 0], shade(a, -0.8)],
        [[1, 0, 98], shade(a, -0.68)],
        [[34, 12, 120], shade(a, -0.55)],
        [[80, 37, 255], a],
        [[166, 144, 255], lav],
        [[214, 204, 255], blend(a, '#ffffff', 0.76)],
        [[243, 240, 255], pale],
        [[255, 255, 255], '#ffffff'],
      ]
  return { svgs, stops, panel: stops }
}

export function skin(theme: ThemeSettings, title: string, titleArt: string | null, original: OriginalArt, sizes: Sizes): Skin {
  if (theme.id === 'plain') return plainSkin(theme, title, titleArt, sizes)
  if (theme.id === 'kagex') return kagexSkin(theme, title, titleArt, original)
  const a = theme.accent
  const noir = theme.id === 'noir'
  const op = (theme.windowOpacity / 100).toFixed(2)
  const svg = (w: number, h: number, inner: string, defs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>`
  const text = (s: string, x: number, y: number, size: number, fill: string, anchor = 'start', extra = '') =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${FONT} ${extra}>${esc(s)}</text>`
  const svgs: Record<string, string> = {}
  const art = titleArt ? `<image width="1920" height="1080" xlink:href="${titleArt}"/>` : ''

  if (!noir) {
    const deep = shade(a, -0.55)
    const size = fit(title, 1100, 150)
    svgs.title = svg(
      1920,
      1080,
      `${
        art ||
        `<rect width="1920" height="1080" fill="url(#sky)"/>
<circle cx="1500" cy="300" r="210" fill="#fff" fill-opacity=".55"/><circle cx="1500" cy="300" r="290" fill="#fff" fill-opacity=".22"/>
<g fill="#fff" fill-opacity=".8"><path d="M1010 420a70 70 0 0 1 130-30a56 56 0 0 1 92 44a40 40 0 0 1-8 80H1000a48 48 0 0 1 10-94z"/><path d="M1560 600a54 54 0 0 1 100-24a44 44 0 0 1 72 34a32 32 0 0 1-6 62H1552a37 37 0 0 1 8-72z"/></g>
<path d="M0 940Q500 800 1000 900T1920 860V1080H0Z" fill="${blend(a, '#8fce9b', 0.7)}" fill-opacity=".75"/>
<path d="M0 1010Q620 900 1180 980T1920 950V1080H0Z" fill="${blend(a, '#5fa873', 0.75)}"/>`
      }
<rect width="1100" height="1080" fill="url(#veil)"/>
${text(title, 150, 330, size, '#fff', 'start', `stroke="#fff" stroke-width="16" stroke-linejoin="round"`)}${text(title, 150, 330, size, deep)}
<rect x="154" y="372" width="120" height="10" rx="5" fill="${a}"/>`,
      `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${blend(a, '#ffffff', 0.35)}"/><stop offset="1" stop-color="#fdf6ec"/></linearGradient>
<linearGradient id="veil"><stop offset="0" stop-color="#fff" stop-opacity=".72"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`,
    )
    for (const [k, label] of Object.entries(TITLE_BUTTONS))
      for (const over of [false, true])
        svgs[`${k}_${over ? 'over' : 'normal'}`] = svg(
          400,
          68,
          `<rect x="2" y="2" width="${over ? 392 : 340}" height="60" rx="30" fill="${over ? a : '#fff'}" fill-opacity="${over ? 1 : 0.88}"/><circle cx="34" cy="32" r="8" fill="${over ? '#fff' : a}"/>${text(label, 60, 43, 30, over ? '#fff' : deep)}`,
        )
    svgs.messagewindow = svg(
      1800,
      330,
      `<rect x="6" y="6" width="1788" height="312" rx="28" fill="${shade(a, -0.62)}" fill-opacity="${op}"/><rect x="6" y="6" width="1788" height="312" rx="28" fill="url(#w)"/><rect x="7.5" y="7.5" width="1785" height="309" rx="27" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3"/><rect x="40" y="306" width="180" height="0" fill="${a}"/>`,
      `<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}" stop-opacity=".45"/><stop offset=".5" stop-color="${a}" stop-opacity="0"/></linearGradient>`,
    )
    svgs.namebox = svg(300, 64, `<rect x="3" y="3" width="292" height="56" rx="28" fill="${a}"/><rect x="4.5" y="4.5" width="289" height="53" rx="26" fill="none" stroke="#fff" stroke-width="3"/>`)
    for (const over of [false, true])
      svgs[`select_${over ? 'over' : 'normal'}`] = svg(
        900,
        74,
        `<rect x="4" y="4" width="892" height="66" rx="33" fill="${over ? a : shade(a, -0.6)}" fill-opacity="${over ? 1 : 0.88}"/><rect x="5.5" y="5.5" width="889" height="63" rx="31" fill="none" stroke="#fff" stroke-opacity="${over ? 1 : 0.7}" stroke-width="3"/>`,
      )
    const stops: Skin['stops'] = [
      [[0, 0, 0], shade(a, -0.75)],
      [[34, 12, 120], shade(a, -0.6)],
      [[80, 37, 255], shade(a, -0.12)],
      [[166, 144, 255], blend(a, '#ffffff', 0.42)],
      [[214, 204, 255], blend(a, '#ffffff', 0.74)],
      [[243, 240, 255], blend(a, '#ffffff', 0.92)],
      [[255, 255, 255], '#ffffff'],
    ]
    return { svgs, stops, panel: stops }
  }

  const size = fit(title, 1000, 140)
  svgs.title = svg(
    1920,
    1080,
    `${
      art ||
      `<rect width="1920" height="1080" fill="#0d0e13"/><circle cx="1380" cy="420" r="640" fill="url(#moon)"/><circle cx="1380" cy="330" r="150" fill="${blend(a, '#e8dfd6', 0.72)}"/>
<g fill="#07080b"><path d="M900 1080V640h120V560h70v80h90V470l80-70 80 70v610z"/><path d="M1420 1080V600h70v-90h50v90h120v480z"/><path d="M1680 1080V700h90v-70h110v70h40v380z"/></g>
<g fill="${a}" fill-opacity=".85"><rect x="950" y="700" width="16" height="26"/><rect x="1120" y="720" width="16" height="26"/><rect x="1246" y="520" width="26" height="40"/><rect x="1500" y="680" width="16" height="26"/><rect x="1590" y="760" width="16" height="26"/><rect x="1790" y="780" width="16" height="26"/></g>`
    }
<rect width="1200" height="1080" fill="url(#veil)"/>
<rect x="150" y="190" width="6" height="190" fill="${a}"/>
${text(title, 190, 335, size, '#f2efe9', 'start', 'letter-spacing="6"')}`,
    `<radialGradient id="moon"><stop offset="0" stop-color="${a}" stop-opacity=".5"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>
<linearGradient id="veil"><stop offset="0" stop-color="#08090c" stop-opacity=".9"/><stop offset="1" stop-color="#08090c" stop-opacity="0"/></linearGradient>`,
  )
  for (const [k, label] of Object.entries(TITLE_BUTTONS))
    for (const over of [false, true])
      svgs[`${k}_${over ? 'over' : 'normal'}`] = svg(
        400,
        68,
        `<rect width="400" height="64" fill="url(#b)"/><rect y="0" width="${over ? 8 : 3}" height="64" fill="${a}"/>${text(label, over ? 48 : 36, 43, 30, over ? '#ffffff' : '#c9c6c0', 'start', 'letter-spacing="4"')}`,
        `<linearGradient id="b"><stop offset="0" stop-color="${over ? a : '#000'}" stop-opacity="${over ? 0.75 : 0.35}"/><stop offset="1" stop-color="${over ? a : '#000'}" stop-opacity="0"/></linearGradient>`,
      )
  svgs.messagewindow = svg(
    1800,
    330,
    `<rect width="1800" height="322" fill="#0b0c10" fill-opacity="${op}"/><rect width="1800" height="3" fill="${a}"/><rect y="319" width="1800" height="3" fill="#fff" fill-opacity=".18"/>`,
  )
  svgs.namebox = svg(300, 64, `<path d="M0 4H300L282 60H0Z" fill="#0b0c10" fill-opacity=".94"/><rect y="4" width="8" height="56" fill="${a}"/>`)
  for (const over of [false, true])
    svgs[`select_${over ? 'over' : 'normal'}`] = svg(
      900,
      74,
      `<rect y="4" width="900" height="66" fill="${over ? blend(a, '#0b0c10', 0.25) : '#0b0c10'}" fill-opacity=".92"/><rect y="4" width="${over ? 900 : 6}" height="${over ? 3 : 66}" fill="${over ? '#fff' : a}"/><rect y="68" width="900" height="2" fill="#fff" fill-opacity=".2"/>`,
    )
  return {
    svgs,
    stops: [
      [[0, 0, 0], '#0b0b0f'],
      [[34, 12, 120], '#1b1c22'],
      [[80, 37, 255], a],
      [[166, 144, 255], blend(a, '#b9b4b0', 0.72)],
      [[214, 204, 255], '#cfcac5'],
      [[243, 240, 255], '#e9e6e1'],
      [[255, 255, 255], '#f4f2ee'],
    ],
    panel: [
      [[0, 0, 0], '#050507'],
      [[34, 12, 120], '#0c0d12'],
      [[80, 37, 255], a],
      [[166, 144, 255], '#343741'],
      [[214, 204, 255], '#4c505c'],
      [[243, 240, 255], '#17181e'],
      [[255, 255, 255], '#ece9e4'],
    ],
  }
}
