// 默认主题“素颜”：照 KAG3 不加修饰的样子，直角、黑底、白字，鼠标移上去垫一块蓝。全部界面图都在这里画。
import type { Skin } from './art.ts'
import { blend, esc, fit, FONT } from './art.ts'
import { layout } from './box.ts'
import type { ThemeSettings } from './project.ts'

const LABELS: Record<string, string> = {
  start: '开始游戏', continue: '继续游戏', extra: '特典', config: '设置', exit: '退出', return: '返回',
  config_controls: '操作方式', config_effectoff: '跳过', config_effecton: '普通', config_fullscreen: '全屏', config_window: '窗口', config_initial: '默认设置',
  config_manual: '手册', config_revert: '全部还原', config_undo: '撤销', config_skipall: '全部', config_skipalrdy: '仅已读', config_title: '标题画面',
  extra_cgmode: 'CG', extra_chart: '流程图', extra_musicmode: '音乐', extra_replaymode: '回想', extra_searchmode: '搜索',
  log_first: '最前', log_last: '最后', log_prevscene: '上一幕', log_nextscene: '下一幕', log_uppage: '上翻', log_downpage: '下翻', log_close: '关闭',
  msg_auto: '自动', msg_back: '上句', msg_config: '设置', msg_exit: '退出', msg_hide: '隐藏', msg_load: '读档', msg_log: '历史', msg_nextscene: '下幕',
  msg_prevchoice: '回选', msg_prevscene: '上幕', msg_qload: '快读', msg_qsave: '快存', msg_rewind: '倒带', msg_save: '存档', msg_screenshot: '截图', msg_skip: '快进',
  musicmode_allrepeat: '全部', musicmode_repeat: '单曲', musicmode_shuffle: '随机', musicmode_play: '播放', musicmode_pause: '暂停', musicmode_stop: '停止', musicmode_title: '标题画面也播放',
  search_go: '搜索', newdata: 'NEW', sprite_flip: '翻转', sprite_shot: '拍照', sprite_add: '添加', sprite_remove: '移除',
}
type Sign = 'up' | 'down' | 'left' | 'right' | 'plus' | 'minus' | 'bars' | 'star' | 'back' | 'here'
const SIGNS: Record<string, Sign> = {
  chart_here: 'here', chart_zoomin: 'plus', chart_zoomout: 'minus', log_bar: 'bars', log_jump: 'back', log_play: 'right', voice_jump: 'back', voice_handle: 'bars',
  replay_next: 'down', replay_prev: 'up', title_next: 'right', title_prev: 'left', sprite_next: 'right', sprite_prev: 'left', sprite_hide: 'left', sprite_show: 'right',
}
const BAR = 'voice_star|log_star|voice_lock'

export type Sizes = Record<string, [number, number]>

export function plainSkin(theme: ThemeSettings, title: string, titleArt: string | null, sizes: Sizes): Skin {
  const lit = theme.accent
  const solid = blend(lit, '#000000', 0.3)
  const op = (theme.windowOpacity / 100).toFixed(2)
  const svg = (w: number, h: number, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">${inner}</svg>`
  const rect = (x: number, y: number, w: number, h: number, fill: string, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${more}/>`
  /** y 是文字的竖直中心。 */
  const text = (s: string, x: number, y: number, size: number, fill = '#ffffff', anchor = 'start') =>
    `<text x="${x}" y="${(y + size * 0.36).toFixed(1)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${FONT}>${esc(s)}</text>`
  const shadowed = (s: string, x: number, y: number, size: number, anchor = 'start') => text(s, x + 2, y + 2, size, '#000000', anchor) + text(s, x, y, size, '#ffffff', anchor)
  const glow = (w: number, h: number) => rect(0, 0, w, h, lit, 'fill-opacity=".59"')
  const frame = (x: number, y: number, w: number, h: number, fill = '#101010', line = '#808080') => rect(x + 1, y + 1, w - 2, h - 2, fill, `stroke="${line}" stroke-width="2"`)
  const sign = (k: Sign, x: number, y: number, r: number, fill = '#ffffff'): string => {
    const tri = (pts: string) => `<path d="M${pts}Z" fill="${fill}"/>`
    const line = (d: string) => `<path d="${d}" fill="none" stroke="${fill}" stroke-width="${r * 0.28}"/>`
    switch (k) {
      case 'down': return tri(`${x - r} ${y - r * 0.8}H${x + r}L${x} ${y + r * 0.9}`)
      case 'up': return tri(`${x - r} ${y + r * 0.8}H${x + r}L${x} ${y - r * 0.9}`)
      case 'right': return tri(`${x - r * 0.8} ${y - r}V${y + r}L${x + r * 0.9} ${y}`)
      case 'left': return tri(`${x + r * 0.8} ${y - r}V${y + r}L${x - r * 0.9} ${y}`)
      case 'plus': return line(`M${x - r} ${y}H${x + r}M${x} ${y - r}V${y + r}`)
      case 'minus': return line(`M${x - r} ${y}H${x + r}`)
      case 'bars': return line(`M${x - r} ${y - r * 0.7}H${x + r}M${x - r} ${y}H${x + r}M${x - r} ${y + r * 0.7}H${x + r}`)
      case 'back': return line(`M${x + r * 0.8} ${y + r * 0.8}V${y - r * 0.2}H${x - r * 0.5}`) + tri(`${x - r * 0.3} ${y - r * 0.9}V${y + r * 0.5}L${x - r} ${y - r * 0.2}`)
      case 'here': return line(`M${x - r * 0.7} ${y - r * 0.7}H${x + r * 0.7}V${y + r * 0.7}H${x - r * 0.7}Z`) + rect(x - r * 0.25, y - r * 0.25, r * 0.5, r * 0.5, fill)
      case 'star': return tri(Array.from({ length: 10 }, (_, i) => { const a = (Math.PI * i) / 5; const q = i % 2 ? r * 0.42 : r; return `${(x + q * Math.sin(a)).toFixed(1)} ${(y - q * Math.cos(a)).toFixed(1)}` }).join('L'))
    }
  }

  const svgs: Record<string, string> = {}
  const put = (name: string, inner: string, w = sizes[name]?.[0], h = sizes[name]?.[1]) => {
    if (w && h) svgs[name] = svg(w, h, inner)
  }

  // ---- 按钮：平时只有字，鼠标移上去或选中时垫蓝色

  for (const [name, [w, h]] of Object.entries(sizes)) {
    const [, base, state] = /^(.*?)(?:_(normal|over|on|off))?$/.exec(name)!
    const over = state === 'over' || state === 'on'
    const back = over ? glow(w, h) : ''
    if (/^(start|continue|extra|config|exit)_(normal|over)$/.test(name)) put(name, back + shadowed(LABELS[base], 20, h / 2, 44))
    else if (/^msg_/.test(name)) put(name, (state === 'on' ? rect(0, 0, 84, 42, solid) : over ? glow(84, 42) : '') + shadowed(LABELS[base], 42, 21, 30, 'middle'), 84, 42)
    else if (LABELS[base]) put(name, (/^musicmode_(play|pause|stop)|^(return|search_go)/.test(name) && !over ? frame(0, 0, w, h) : back) + text(LABELS[base], w / 2, h / 2, fit(LABELS[base], w - 12, Math.min(34, h * 0.56)), '#ffffff', 'middle'))
    else if (SIGNS[base]) put(name, back + sign(SIGNS[base], w / 2, h / 2, Math.min(w, h) * 0.24))
    else if (new RegExp(`^(${BAR})_`).test(name)) put(name, base === 'voice_lock' ? frame(w / 2 - 11, h / 2 - 11, 22, 22, state === 'on' ? '#ffffff' : 'none') : sign('star', w / 2, h / 2, w * 0.36, state === 'on' ? '#ffffff' : '#606060'))
    else if (/^(config_tab|page)\d+_/.test(name)) put(name, back + text(/\d+/.exec(base)![0], w / 2, h / 2, 34, '#ffffff', 'middle'))
    else if (/^track\d+_/.test(name)) put(name, back + text(`曲目 ${/\d+/.exec(base)![0]}`, 16, h / 2, 26))
    else if (/^(config_choice\d+|music_view|replay_tab|sprite_open|cgmode_page0|search_row|dialog_button)$/.test(base)) put(name, over ? glow(w, h) : base === 'dialog_button' ? frame(0, 0, w, h, '#202020') : base === 'search_row' ? rect(0, h - 1, w, 1, '#404040') : rect(0, 0, w, h, '#000000', 'fill-opacity="0"'))
  }
  put('newdata', rect(0, 0, 95, 40, solid) + text('NEW', 47.5, 20, 26, '#ffffff', 'middle'))
  for (const over of [false, true]) {
    const s = over ? 'over' : 'normal'
    const line = over ? lit : '#606060'
    put(`cgmode_thum_${s}`, frame(0, 0, 214, 123, '#101010', line) + text('?', 107, 61, 48, '#606060', 'middle'))
    put(`replay_thum_${s}`, frame(0, 0, 214, 123, '#101010', line) + sign('right', 109, 61, 22))
    const box = over ? lit : '#ffffff'
    put(`dialog_check_${s}`, frame(8, 8, 28, 28, '#000000', box))
    const bar = over ? 'slidebar_over' : 'slidebar'
    put(bar, rect(8, 4, 14, 36, over ? lit : '#ffffff'))
  }
  put('config_track', rect(10, 8, 396, 4, '#808080'))
  put('musicmode_record', rect(20, 20, 220, 220, '#101010', 'stroke="#808080" stroke-width="2"') + sign('right', 136, 130, 44, '#808080'))
  put('check', frame(0, 0, sizes.check?.[0] ?? 1, sizes.check?.[1] ?? 1, '#ffffff'))

  // ---- 对话框和行末的 ▼

  const { bottom, full } = layout('plain')
  const box = (name: string, b: { width: number; height: number }, fill: string) => put(name, rect(0, 0, b.width, b.height, fill, `fill-opacity="${op}"`), b.width, b.height)
  // 选项和对话框一样宽，字多也放得下
  put('select_normal', rect(0, 0, bottom.width, 74, '#000000', `fill-opacity="${op}"`), bottom.width, 74)
  put('select_over', rect(0, 0, bottom.width, 74, '#000000', `fill-opacity="${op}"`) + glow(bottom.width, 74), bottom.width, 74)
  put('select_full', rect(0, 0, bottom.width, 74, '#000000', 'fill-opacity="0"'), bottom.width, 74)
  box('messagewindow', bottom, '#000000')
  box('messagewindow_full', full, '#000000')
  box('messagewindow_memory', bottom, '#2c1c0a')
  box('messagewindow_memory_full', full, '#2c1c0a')
  put('namebox', rect(0, 0, 300, 64, '#000000', `fill-opacity="${op}"`))
  const mark = (x: number, dy: number) => sign('down', x + 22, 21 + dy, 12, '#000000') + sign('down', x + 20, 19 + dy, 12)
  for (const n of ['LineBreak', 'LineBreak_read', 'PageBreak', 'PageBreak_read']) {
    put(n, mark(0, 0))
    put(`${n}_a`, Array.from({ length: 16 }, (_, i) => mark(i * 43, Math.round((i / 15) * 5))).join(''))
  }

  // ---- 整页画面：黑底，标题下一条线，面板是细框

  const page = (name: string, head: string, inner = '') => put(name, rect(0, 0, 1920, 1080, '#000000') + text(head, 296, 124, 64) + rect(290, 171, 1340, 2, '#808080') + inner)
  const dim = (s: string, x: number, y: number, anchor = 'middle') => text(s, x, y, 26, '#c0c0c0', anchor)
  const panels = frame(300, 206, 620, 780) + frame(1000, 206, 620, 780)
  page('cgmode_base', 'CG 鉴赏', frame(662, 294, 984, 640))
  page('replaymode_base', '回想', frame(662, 294, 984, 640))
  page('chart_base', '流程图', frame(300, 206, 1320, 734))
  page('config_pages_base', '设置', panels)
  const rows = ['画面模式', '文字速度', '自动速度', '演出速度', '快进模式'].map((s, i) => text(s, 322, 237 + i * 130, 32) + (i ? rect(314, 206 + i * 130, 592, 1, '#606060') : ''))
  const rail = (x: number, y: number, lo: string, hi: string) => rect(x, y, 396, 4, '#808080') + dim(lo, x - 36, y + 2) + dim(hi, x + 432, y + 2)
  page(
    'config_base',
    '设置',
    panels + rows.join('') + rail(412, 425, '慢', '快') + rail(412, 555, '慢', '快') +
      ['BGM 音量', '音效音量', '语音音量'].map((s, i) => text(s, 1022, 237 + i * 130, 32) + (i ? rect(1014, 206 + i * 130, 592, 1, '#606060') : '') + rail(1112, 295 + i * 130, '小', '大')).join(''),
  )
  page('save_base', '存档')
  page('load_base', '读档')
  page('musicmode_base', '音乐', frame(300, 262, 490, 696) + frame(850, 262, 770, 696))
  page('searchmode_base', '搜索', frame(300, 206, 880, 62) + frame(300, 300, 1346, 634))
  put('sprite_base', rect(0, 0, 680, 1080, '#000000') + rect(678, 0, 2, 1080, '#808080') + text('角色', 66, 124, 64) + rect(60, 171, 560, 2, '#808080') + frame(66, 830, 548, 60))
  put('log_base', rect(0, 0, 1920, 1080, '#000000', 'fill-opacity=".85"') + rect(1824, 316, 4, 508, '#606060'))
  for (const [n, line] of [['sl_win_base', '#606060'], ['load_win_over', lit], ['save_win_over', lit]])
    put(n, frame(0, 0, 650, 149, n === 'sl_win_base' ? '#101010' : blend(lit, '#000000', 0.72), line) + rect(9, 9, 234, 132, '#000000') + text('无数据', 126, 75, 26, '#606060', 'middle') + rect(260, 74, 366, 2, '#404040'))
  const dialog = (name: string, x: number, y: number, w: number, h: number) => put(name, rect(0, 0, 1920, 1080, '#000000', 'fill-opacity=".5"') + frame(x, y, w, h, '#000000'))
  dialog('dialog_base', 580, 380, 770, 310)
  dialog('dialog_wide_base', 420, 330, 1090, 410)
  put('dialog_panel', frame(0, 0, 128, 128, '#000000'))

  // ---- 标题画面

  const size = fit(title, 1500, 80)
  put('title', (titleArt ? `<image width="1920" height="1080" xlink:href="${titleArt}"/>` : rect(0, 0, 1920, 1080, '#000000')) + (titleArt ? text(title, 172, 282, size, '#000000') : '') + text(title, 170, 280, size), 1920, 1080)

  const stops: Skin['stops'] = [
    [[0, 0, 0], '#000000'],
    [[80, 37, 255], lit],
    [[255, 255, 255], '#ffffff'],
  ]
  return { svgs, stops, panel: stops, code: (file, src) => recolorCode(file, src, solid, lit) }
}

// ------------------------------------------------------------------ 代码里写死的颜色

/** 示例的配色是浅底深字，这里改成黑底白字：六位数的是文字颜色，八位数的是色块。 */
const TEXT: Record<string, string> = {
  '5025ff': 'ffffff', '24107a': 'ffffff', '010062': '000000', '8a74ff': 'b0b0b0', '9a86e8': '808080', d6ccff: 'd0d0d0', '5c4cb4': 'c0c0c0', '8070b8': 'a0a0a0',
  '9a90c0': '707070', '302060': 'd0d0d0', '8a3cc8': 'c0c0c0', b4a8e0: '808080', '4a1fe0': 'a0b4ff', a0a0b8: '707070', '101040': '000000', '707090': '606060',
}
const BLOCK: Record<string, string> = {
  a690ff: '505050', '010062': '000000', '8c78e0': '909090', b8acd8: '505050', '8070b8': 'a0a0a0', d8cfff: '404040', e2dbff: '303030', eae6f5: '101010',
  '241a6e': '000000', '2a1a66': '000000', '240e6a': '000000', '101040': '000000',
}
const SPECIAL: Record<string, [string, string][]> = {
  'Override.tjs': [
    ['on && !dim ? 0xffffffff : 0xff5025ff', 'on && !dim ? 0xff5025ff : 0xff303030'],
    ['var edge = on ? 0xffffffff : 0xff5025ff', 'var edge = on ? 0xff5025ff : 0xff606060'],
    ['on ? 0xff5025ff : 0xffffffff', 'on ? 0xff5025ff : 0xff101010'],
    ['over ? 0xff6a45ff : 0xf0ffffff', 'over ? 0xff5025ff : 0xff101010'],
    ['0xe6a690ff', '0xe6000000'],
  ],
  'Flowchart.tjs': [
    ['cur ? 0xffe2dbff : st == "locked" ? 0xffeae6f5 : 0xffffffff', 'cur ? 0xff303c66 : st == "locked" ? 0xff101010 : 0xff202020'],
    ['disc(l, x + 2, y + 2, 9, 0xffffffff)', 'disc(l, x + 2, y + 2, 9, 0xff000000)'],
  ],
  'QuickPanels.tjs': [
    ['fillRect(cx + 2, ty + 2, cw - 4, 8, 0xffffffff)', 'fillRect(cx + 2, ty + 2, cw - 4, 8, 0xff202020)'],
    ['sel ? 0xff5025ff : 0xffffffff', 'sel ? 0xff5025ff : 0xff101010'],
    ['on ? 0xffffd84a : 0xffffffff', '0xffffffff'],
  ],
  'QuickMenu.tjs': [['i == hover ? 0xffffd84a : 0xffffb020', '0']],
  'MenuBar.tjs': [
    ['barColor:0xf3f0ff, barLine:0xa690ff, textColor:0x010062, hiliteColor:0x5025ff, hiliteText:0xffffff', 'barColor:0xf0f0f0, barLine:0xd0d0d0, textColor:0x000000, hiliteColor:0x{solid}, hiliteText:0xffffff'],
    ['disabledText:0xa690ff, disabledHilite:0xe6deff, boxColor:0xffffff, boxBorder:0x5025ff, shadowColor:0x5025ff', 'disabledText:0xa0a0a0, disabledHilite:0xe0e0e0, boxColor:0xf0f0f0, boxBorder:0xa0a0a0, shadowColor:0x000000'],
    ['separatorColor:0xd6ccff, shortcutColor:0x5f4fb0', 'separatorColor:0xc8c8c8, shortcutColor:0x606060'],
  ],
  'Manual.tjs': [
    ['veil:0xd8100c38, paper:0xfffcfbff, border:0xff5025ff, note:0xffeee9ff', 'veil:0xd8000000, paper:0xff101010, border:0xff808080, note:0xff202020'],
    ['rule:0xffc4b6ff', 'rule:0xff505050'],
    ['size:30, color:0x010062', 'size:30, color:0xffffff'],
  ],
  'ScenePreview.tjs': [['var border = 0xff5025ff, fill = 0xf8ffffff, shadowColor = 0xffa690ff', 'var border = 0xff808080, fill = 0xf8101010, shadowColor = 0xff000000']],
  'YesNoDialogLayer.tjs': [['askTextFieldColor = 0xffffff, askTextFieldTextColor = 0x010062', 'askTextFieldColor = 0x202020, askTextFieldTextColor = 0xffffff']],
  'MyHistoryLayer.tjs': [['.imageHeight, 0xff5025ff)', '.imageHeight, 0xff808080)']],
}

function recolorCode(file: string, src: string, solid: string, lit: string): string {
  let s = src
  for (const [a, b] of SPECIAL[file] ?? []) {
    if (!s.includes(a)) throw new Error(`${file} 里找不到要换色的内容：${a}`)
    s = s.replaceAll(a, b.replace('{solid}', solid.slice(1)))
  }
  return s.replace(/0x([0-9a-f]{2})?([0-9a-f]{6})\b/gi, (all, alpha: string | undefined, c: string) => {
    const key = c.toLowerCase()
    if (!alpha) return TEXT[key] ? `0x${TEXT[key]}` : all
    if (key === '5025ff' || key === 'ffb020') return `0x${alpha}${(alpha.toLowerCase() === 'ff' ? solid : lit).slice(1)}`
    return BLOCK[key] ? `0x${alpha}${BLOCK[key]}` : all
  })
}
