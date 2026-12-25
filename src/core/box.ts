// 每套主题的对话框摆在哪儿。写法同 KAG 的 [position]，由 krc.tjs 使用。
import type { ThemeSettings } from './project.ts'

export interface Box {
  left: number
  top: number
  width: number
  height: number
  [attr: string]: number | string
}
export interface Layout {
  /** 画面下方三分之一。 */
  bottom: Box
  /** 铺满全屏。 */
  full: Box
  /** 名字写在正文里，不用名字框。铺满时一律如此。 */
  nameInText: boolean
  /** 选项写成文字，靠左排。 */
  textChoices: boolean
  /** 对话框右下角用文字按钮，只留常用的。 */
  textMenu: boolean
}

const NAME = { nameleft: 36, nametop: -30, namewidth: 300, nameheight: 64, namealign: 0, namevalign: 0, namefit: 'squeeze', namemargin: 14 }

export function layout(id: ThemeSettings['id']): Layout {
  if (id === 'plain') {
    const at = { left: 28, width: 1864, margint: 32, marginr: 48, marginb: 66, faceleft: 40, facetop: 40, facewidth: 250, faceheight: 250, ...NAME }
    return { bottom: { ...at, top: 712, height: 340 }, full: { ...at, top: 28, height: 1024 }, nameInText: true, textChoices: true, textMenu: true }
  }
  const at = { left: 60, width: 1800, margint: 66, marginr: 60, marginb: 92, faceleft: 40, facetop: 56, facewidth: 250, faceheight: 250, ...NAME }
  return { bottom: { ...at, top: 714, height: 330 }, full: { ...at, top: 36, height: 1008 }, nameInText: false, textChoices: false, textMenu: false }
}
