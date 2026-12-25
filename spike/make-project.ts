// 用示例工程造一个全中文的测试工程：中文目录（带空格）、中文标签、中文变量、完整中文字体。
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const FONT = 'C:/Windows/Fonts/NotoSansSC-VF.ttf' // 本机自带的完整字体，仅用于本地测试
const BOM = '\ufeff'

const ZH_UI =
  'KAGLanguage.ui = function(text, lang) { if (typeof text != "String" || text == "") return text; var r = find(tableFor(lang).strings, text); return r !== void ? r : text; } incontextof KAGLanguage; KAGLanguage.loadTable();'

export const SCENE = `*s_0001|放学后
[initscene]
[教室 黄昏]
[小雪 微笑 居中]
【小雪】你还没回去吗？
风吹起了窗帘。
【小雪/？？？】生僻字也要能显示：龘靐齉爩，彧翀赟。
[小雪 生气 吓一跳]
【小雪】你在听我说话吗？
[eval exp="f.小雪好感 = 1"]
[seladd text="一起走" target=*s_0002]
[seladd text="再待会儿" target=*s_0003]
[select]

*s_0002|回家路上
[eval exp="f.小雪好感 += 2"]
[小雪 微笑 靠左]
【小雪】那就一起走吧。
[jump target=*s_0004]

*s_0003|天台
【小雪】那我先走了。

*s_0004|第二天早上
[if exp="f.小雪好感 >= 3"]
【小雪】早上好！
[else]
【小雪】……早。
[endif]
第一章结束。
[jump storage=title.ks target=*backtotitle]
`

/** angle：放有 libEGL.dll / libGLESv2.dll 的目录，离屏运行时需要；不给就用显卡驱动自带的 GLES。 */
export function makeProject(vendor: string, dir: string, angle?: string) {
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  cpSync(join(vendor, 'sample'), dir, { recursive: true })
  if (angle) for (const f of ['libEGL.dll', 'libGLESv2.dll']) cpSync(join(angle, f), join(dir, f))
  const edit = (f: string, fn: (s: string) => string) => {
    const p = join(dir, 'data', f)
    const before = readFileSync(p, 'utf8')
    const after = fn(before)
    if (after === before) throw new Error(`没有改到 ${f}`)
    writeFileSync(p, after)
  }
  const nl = '\r\n'
  edit('main/envinit.tjs', (s) =>
    s
      .replace(/"times" => %\[/, (m) => `${m}${nl}"黄昏" => %[ "prefix" => "02" ],`)
      .replace(/"stages" => %\[/, (m) => `${m}${nl}"教室" => %[ "image" => "bg01_TIME" ],`)
      .replace(/"positions" => %\[/, (m) => `${m}${nl}"居中" => %[ "xpos" => int 0 ], "靠左" => %[ "xpos" => int -480 ],`)
      .replace(/"actions" => %\[/, (m) => `${m}${nl}"吓一跳" => %[ "time" => 320, "top" => %[ handler:"TriangleAction", vibration:-70, ontime:110, offtime:210 ] ],`)
      .replace(/"characters" => %\[/, (m) => `${m}${nl}"小雪" => %[ "poses" => %[ "站立" => %[ "image" => "ch_LEVEL_DRESS_FACE", "dresses" => %[ "校服" => "0" ], "defaultDress" => "0", "faces" => %[ "微笑" => "1", "生气" => "2", "难过" => "3" ], "defaultFace" => "1" ] ], "defaultPose" => "站立", "faceCrop" => %[ "level" => "0", "left" => 90, "top" => 70, "width" => 360, "height" => 360 ] ],`),
  )
  edit('main/Config.tjs', (s) => s
      .replace('KAGLanguageList = "en,ja,zh-cn,zh-tw"', 'KAGLanguageList = "zh-cn"')
      .replace('!!scflags.fullScreen : true', '!!scflags.fullScreen : false'))
  // 框架规定第一语言不查翻译表，只做中文游戏时菜单会是英文；这里改为照常查中文表
  edit('main/Override.tjs', (s) => s.replace(/^\ufeff?/, (m) => `${m}${ZH_UI}${nl}`))
  cpSync(FONT, join(dir, 'data/others/测试字体.ttf'))
  writeFileSync(
    join(dir, 'data/main/fonts.csv'),
    `${BOM}测试黑体\t测试字体.ttf\tmessage interface heading number\t*\t测试黑体\tOFL\r\nRoboto\t\t*\t*\t\tApache\r\n`,
  )
  writeFileSync(join(dir, 'data/scenario/ch1.ks'), BOM + SCENE.replaceAll('\n', '\r\n'))
  edit('scenario/!scnlist.txt', (s) => `${s.trimEnd()}\nch1.ks\n`)
}
