// 从 vendor/ 里的引擎示例生成作品模板和随软件分发的文件，放进 resources/。
// 示例的演示剧情、角色、视频和其他语言都不带走。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { RULES, ruleSvg } from '../src/core/art.ts'
import { newProject } from '../src/core/project.ts'
import { drawSvg, fill, readPng, setFonts, writePng, type Rgb } from '../src/main/imaging.ts'
import { applyTheme } from '../src/main/theme.ts'
import { zipFolder } from '../src/main/zip.ts'

const root = resolve(import.meta.dirname, '..')
const vendor = join(root, 'vendor')
const sample = join(vendor, 'sample')
const res = join(root, 'resources')
const out = join(res, 'template')
const font = join(res, 'fonts/NotoSansSC-Medium.ttf')
if (!existsSync(sample)) throw new Error('缺少引擎文件，请先运行 npm run vendor')
if (!existsSync(font)) throw new Error('缺少 resources/fonts/NotoSansSC-Medium.ttf，做法见 docs/技术方案.md 的“开发”一节')
setFonts(join(res, 'fonts'))
/** 占位图：template-src/art 里的名字 → 软件里的名字。 */
const ART = [['栞-水手服.png', 'shiori-sailor.png'], ['栞-冬装.png', 'shiori-winter.png'], ['背景-白天.jpg', 'background-day.jpg'], ['背景-黄昏.jpg', 'background-eve.jpg'], ['CG.jpg', 'event.jpg']]

for (const d of ['template', 'engine', 'release', 'art', 'look']) rmSync(join(res, d), { recursive: true, force: true })
mkdirSync(join(out, 'main'), { recursive: true })

// ---- 框架和界面图

cpSync(join(sample, 'template/system'), join(out, 'system'), {
  recursive: true,
  filter: (f) => !/_(ja|zh-tw)\.(txt|json)$/.test(f),
})
const dirs = ['main', 'image', 'sound', 'effect', 'scenario', 'bgimage', 'fgimage', 'evimage', 'bgm', 'voice', 'rule', 'thum', 'others', 'lang/zh-cn']
for (const d of dirs) mkdirSync(join(out, d), { recursive: true })
cpSync(join(sample, 'data/startup.tjs'), join(out, 'startup.tjs'))
for (const d of ['main', 'image', 'effect']) cpSync(join(sample, 'data', d), join(out, d), { recursive: true })
// 中文界面图直接当默认图
const zh = join(sample, 'data/lang/zh-cn')
for (const f of readdirSync(zh)) if (f.endsWith('.png')) cpSync(join(zh, f), join(out, 'image', f))
cpSync(join(zh, 'lang.json'), join(out, 'lang/zh-cn/lang.json'))
for (const f of readdirSync(join(sample, 'data/sound'))) if (f.startsWith('ui_')) cpSync(join(sample, 'data/sound', f), join(out, 'sound', f))
for (const f of ['black.png', 'white.png']) {
  cpSync(join(sample, 'data/bgimage', f), join(out, 'bgimage', f))
  cpSync(join(sample, 'data/thum', `thum_${f}`), join(out, 'thum', `thum_${f}`))
}
for (const f of ['title_evening', 'title_pip', 'logo', 'about_logo', 'eyecatch', 'emblem']) rmSync(join(out, 'image', `${f}.png`), { force: true })
for (const f of readdirSync(join(out, 'image'))) if (/^(config_voice\d|config_lang|glossary|name_base|extra_glossary)/.test(f)) rmSync(join(out, 'image', f))

// ---- 改动示例脚本。每一处都必须真的改到，否则报错，免得换引擎版本后悄悄失效

const read = (f: string) => readFileSync(join(out, f), 'utf8')
const write = (f: string, s: string) => writeFileSync(join(out, f), s)
function edit(f: string, ...changes: [string | RegExp, string | ((all: string) => string)][]) {
  const raw = read(f)
  const crlf = raw.includes('\r\n')
  let s = raw.replaceAll('\r\n', '\n')
  for (const [a, b] of changes) {
    const from = typeof a === 'string' ? a.replaceAll('\r\n', '\n') : a
    const to = typeof b === 'string' ? b.replaceAll('\r\n', '\n') : b
    const next = typeof to === 'function' || typeof from === 'string' ? s.replace(from, typeof to === 'function' ? to : () => to) : s.replace(from, to)
    if (next === s) throw new Error(`${f} 里找不到要改的内容：${from}`)
    s = next
  }
  write(f, crlf ? s.replaceAll('\n', '\r\n') : s)
}
const own = (f: string) => readFileSync(join(root, 'template-src', f), 'utf8')

edit('main/Config.tjs', ['KAGLanguageList = "en,ja,zh-cn,zh-tw"', 'KAGLanguageList = "zh-cn"'], ['!!scflags.fullScreen : true', '!!scflags.fullScreen : false'], [';debugMenu.visible = true;', ';debugMenu.visible = false;'])
edit(
  'main/Override.tjs',
  [/^\ufeff?/, '\ufeffKAGLoadScript("krc.tjs");\r\n'],
  [/KAGDefineOption\(%\[ name:"languageNote"[\s\S]*?\]\);/, ''],
  [/KAGDefineOption\(%\[ name:"voiceNote"[\s\S]*?\]\);/, ''],
  [/KAGDefineOption\(%\[ name:"heroName".*\]\);/, ''],
  ['list.add("title_evening") if sf.clear || tf.allseen;', ''],
  [/KAGDefineOption\(%\[ name:"titleGreeter"[\s\S]*?\}\s*\]\);/, ''],
  ['if (typeof global.KAGGreeting == "undefined" || KAGOptionGet("titleGreeter") == "off") return;', 'return;'],
  ['if (tf.greetingSaid || typeof global.KAGGreeting == "undefined" || KAGOptionGet("titleGreeter") == "off") return;', 'return;'],
)
write('main/Override.tjs', read('main/Override.tjs').trimEnd() + '\r\n\r\nKAGLoadScript("custom.tjs");\r\n')
edit('main/Override.tjs', ['"faceWindow", "titleGreeter" ]', '"faceWindow" ]'], ['[ "heroName", "subtitles"', '[ "subtitles"'], ['"volumeSamples", "voiceNote", "movieVolume"', '"volumeSamples", "movieVolume"'])
edit('main/AfterInit.tjs', [/KAGDefineVoiceOptions\(\[[^\]]*\]\)/, 'KAGDefineVoiceOptions([])'])
write('main/AfterInit.tjs', read('main/AfterInit.tjs').trimEnd() + '\r\n\r\nkrcOptions();\r\n')
edit('main/Storages.tjs', [/^.*"fgimage\/pip".*$/m, ''])
edit('main/first.ks', ['sf.software_title = "KAGEX Sample";', 'sf.software_title = krcSettings.title;'], ['[call storage="logo.ks" target="*logo"]', ''], [/^\[selopt normal=.*\]$/m, (all) => `${all}\n[eval exp="krcChoiceFont()"]`])
edit(
  'main/title.ks',
  [/^\[eval exp="heroFromSf\(\)"\]\r?\n/m, ''],
  [/^\[jump storage=namescreen\.ks.*\r?\n/m, ''],
  ['[jump storage=s0001.ks]', '[call storage=krc_values.ks]\r\n[jump storage="&krcSettings.startStorage"]'],
  ['[eval exp="titleMusicStart()"]', '[eval exp="titleMusicStart()"]\r\n[eval exp="krcTitleMusic()"]'],
)
edit(
  'main/config.ks',
  [/; Language:[\s\S]*?(?=; BGM Volume)/, ''],
  [/\[if exp="kag\.languageAvailable"\]\r?\n\[locate x=948[\s\S]*?\[endif\]\r?\n/, ''],
  ['[locate x=1000 y=78]', '[locate x=948 y=78]'],
  [/; Voice Buttons:[\s\S]*?(?=\[jump target=\*nav\])/, ''],
)
// 设置画面重新分页：去掉多语言、逐个角色的语音和名词解释以后，原来的 8 页里有空的，也有一页放不下
edit(
  'main/Override.tjs',
  ['"screenshotWindow", "screenshotFormat", "saveComments" ] ],', '"screenshotWindow", "screenshotFormat" ] ],'],
  ['"movieRightClick", "movieQuality", "reduceMotion" ] ],', '"movieRightClick", "movieQuality", "movieVolume", "reduceMotion" ] ],'],
  [/ {4}\/\/ the characters' voices \(configVoiceOptions[\s\S]*?\n.*\n/, ''],
  ['[ [ "textFont", "textOutline", "textOutlineColor", "textShadow", "textShadowColor", "readColor" ],\n      [ void, void, void, void, "glossaryMarks", "glossaryColor" ] ],', '[ [ "textOutline", "textOutlineColor", "textShadow", "textShadowColor", "readColor" ], [] ],'],
  [/ {4}\/\/ the languages \(Language\.tjs[\s\S]*?"hideCursorIdle" \] \],\n/, ''],
  ['[ "screenTransition", "screenshotPlace", "screenshotOpen", "screenshotCopy" ] ]', '[ "screenTransition", "screenshotPlace", "screenshotOpen", "screenshotCopy", "saveComments", "volumeSamples" ] ]'],
  ['    if (tf.configPage == 5) page[0] = configVoiceOptions;\n', ''],
  ['if (tf.configPage == 9) KAGReadAloudVoices();', 'if (tf.configPage == 7) KAGReadAloudVoices();'],
  ["if (tf.configPage == 7) {\n        // the text's look", "if (tf.configPage == 6) {\n        // the text's look"],
)
edit(
  'main/config.ks',
  [/\[locate x=792 y=78\]\n\[button name="config_tab5"[^\n]*\n/, ''],
  ['[locate x=844 y=78]\n[button name="config_tab6" exp="setConfigPage(6)"', '[locate x=792 y=78]\n[button name="config_tab5" exp="setConfigPage(5)"'],
  ['[locate x=896 y=78]\n[button name="config_tab7" exp="setConfigPage(7)"', '[locate x=844 y=78]\n[button name="config_tab6" exp="setConfigPage(6)"'],
  ['[locate x=948 y=78]\n[button name="config_tab9" exp="setConfigPage(9)"', '[locate x=896 y=78]\n[button name="config_tab7" exp="setConfigPage(7)"'],
)
// 朗读声音的全名太长，按钮上挤成一团
edit('system/ReadAloud.tjs', ['list.add([ v.name, v.id ]);', 'list.add([ v.name.replace(/^Microsoft /, "").replace(/( Desktop| Online| - | \\().*$/, ""), v.id ]); // KR Creator'])
// 上游没翻译的调试菜单，导出的源码工程里看得到
const DEBUG_ITEMS = {
  'Restart This Script': '从这份剧本开头重来',
  'Go to a Line ...': '跳到某一句 ...',
  'Flags ...': '查看和修改数值 ...',
  "Copy the Voice's File Name": '复制这句语音的文件名',
  'Copy Where the Game Is': '复制现在演到的位置',
  'Open This Line in an Editor': '在编辑器里打开这一行',
  'Write a Bug Report': '写一份问题报告',
  'Trace Tags in the Log': '在日志里记下每条指令',
  'Layers and World into the Log': '把图层和人物写进日志',
  'Return to Previous Trace': '返回上一个通过记录',
  'Standing Sprite Reference Window': '立绘参考窗口',
}
edit('system/kagex_zh-cn.json', ['    "Debug": "调试",\n', '    "Debug": "调试",\n' + Object.entries(DEBUG_ITEMS).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')], ['Q.SAVE 或 Shift+S', '“快存”或 Shift+S'], ['Q.LOAD 或 Shift+L', '“快读”或 Shift+L'])
// CG 鉴赏：作品里的 CG 都在一页，不用示例按角色分的那排按钮
edit('main/Override.tjs', ['tf.cgpagenum = 6;', 'tf.cgpagenum = 1;'])
edit(
  'main/cgmode.ks',
  [/(?:\[locate x=290 y=\d+\]\n\[button name="cgmode_page[1-5]"[^\n]*\n)+/, ''],
  // 角色鉴赏只认示例的四个角色，而且会把没看过的背景都列出来
  [/; Sprite Mode[\s\S]*?drawButtonLabel\(kag\.current\.names\.sprite_open[^\n]*\n/, ''],
  ["[eval exp='setCgmodePageButton()']", "[eval exp='setCgmodePageButton()']\n[eval exp='drawButtonLabel(kag.current.names.cgmode_page0, \"CG\", [0xffffff, 0xffffff, 0xffffff])']"],
)
for (const st of ['normal', 'over']) cpSync(join(out, `image/sprite_open_${st}.png`), join(out, `image/cgmode_page0_${st}.png`))
for (const f of readdirSync(join(out, 'image'))) if (/^(cgmode_page[1-5]|config_tab[89])_/.test(f)) rmSync(join(out, 'image', f))
// 菜单栏：菜单打开时框架把它当成弹窗，里面的存档、设置、退出全变灰。按没有弹窗时的状态来画
edit('system/MenuBar.tjs', [
  /(\tfunction addBox\(node, x, y, keyboard\)\n\t\{\n)/,
  '$1\t\tvar dialog = window.currentDialog; // KR Creator\n\t\twindow.currentDialog = void;\n\t\twindow.setMenuAccessibleAll();\n\t\twindow.currentDialog = dialog;\n',
])
// 手册：示例自己的两页是英文的，换成框架的中文页
for (const n of ['index', 'support']) cpSync(join(out, `system/kagexmanual_${n}_zh-cn.txt`), join(out, `main/manual_${n}.txt`))
// 历史记录的字体原来是日文的，缺一部分简体字
edit('main/Config.tjs', [';fontName = "Yu Gothic Medium,Yu Gothic,Noto Sans JP,Roboto";', ';fontName = "Noto Sans SC Medium,Roboto";'], [';userFace = "Yu Gothic Medium,Yu Gothic,Noto Sans JP,Roboto";', ';userFace = "Noto Sans SC Medium,Roboto";'])
for (const f of ['logo.ks', 'glossary.ks', 'namescreen.ks', 'about.ks', 'terms.csv', 'greetings.csv', 'manual_demos.txt', 'credits.txt', 'charinit.csv', 'charanim.csv', 'envinit.tjs', 'Scenes3D.tjs', 'fonts.csv'])
  rmSync(join(out, 'main', f), { force: true })
edit('main/Override.tjs', [/^KAGLoadScript\("Scenes3D\.tjs"\).*$/m, ''])
for (const f of readdirSync(join(out, 'main')))
  if (f.endsWith('.ks')) {
    const s = read(`main/${f}`)
    const t = s.replace(/\[locate[^\]]*\]\s*\r?\n\[button name="extra_glossary"[^\r\n]*\r?\n/g, '')
    if (t !== s) write(`main/${f}`, t)
  }

// 鼠标用玩家系统自己的。示例的指针是画在画面上的一张图，会慢半拍；而且点击时引擎忘了扣掉菜单栏的高度，指针会往下跳一截
rmSync(join(out, 'main/cursors.csv'))
for (const f of readdirSync(join(out, 'image'))) if (/^cursor_\w+\.png$/.test(f)) rmSync(join(out, 'image', f))

const bom = '\ufeff'
write('main/cglist.csv', `${bom}# 由 KR Creator 生成\r\npage0,black\r\n`)
write('main/musiclist.csv', `${bom}# 由 KR Creator 生成\r\n`)
write('main/replaylist.csv', `${bom}# 由 KR Creator 生成\r\n`)
write('main/flowchart.csv', `${bom}# 由 KR Creator 生成\r\n`)
write('main/fonts.csv', `${bom}Noto Sans SC Medium\tNotoSansSC-Medium.ttf\tmessage interface heading number\t*\t思源黑体\tSIL Open Font License 1.1\r\nRoboto\t\t*\t*\t\tApache License 2.0\r\n`)
cpSync(font, join(out, 'others/NotoSansSC-Medium.ttf'))
cpSync(join(sample, 'data/others/notosanscjk-OFL.txt'), join(out, 'others/NotoSansSC-OFL.txt'))
rmSync(join(out, 'system/notosansjp-regular.otf'), { force: true })
rmSync(join(out, 'system/notosansjp-OFL.txt'), { force: true })
const sysFonts = read('system/fonts.csv')
write('system/fonts.csv', sysFonts.split(/\r?\n/).filter((l) => !/notosansjp/i.test(l)).join('\r\n'))

// 引擎的剧本编译器按文件先后推算每个场景开头的画面，从选项跳来的场景会带着别的分支里的角色。
// 这里让它记住第一次跳到该场景时的画面；只有接着上一场景往下走时才沿用上一场景。
edit(
  'system/SceneParser.tjs',
  ['\n\tvar exits = [];', '\n\tvar krcInner = %[]; // KR Creator: label -> the state at the first jump or choice to it in this script\n\tvar exits = [];'],
  ['\t\texits = [];\n', '\t\texits = [];\n\t\tkrcInner = %[];\n'],
  [
    '\t\tif (storage === void || storage == "") return;\n\t\tstorage = Storages.extractStorageName(storage);\n\t\tif (storage.toLowerCase() == ((string)cstorage).toLowerCase()) return;\n',
    `\t\tif (storage === void || storage == "" || Storages.extractStorageName(storage).toLowerCase() == ((string)cstorage).toLowerCase()) {
\t\t\tif (target === void || target == "") return;
\t\t\tvar key = target.toLowerCase();
\t\t\tif (krcInner[key] !== void) return;
\t\t\tcloseMessage(SCN_TEXTFLAG_NOWAIT);
\t\t\tkrcInner[key] = saveState();
\t\t\treturn;
\t\t}
\t\tstorage = Storages.extractStorageName(storage);
`,
  ],
  ['\t\tfinishScene(label);\n\t\tbeginScene(label, title, line, titled);\n', '\t\tfinishScene(label);\n\t\tif (dead && krcInner[label.toLowerCase()] !== void) restoreState(krcInner[label.toLowerCase()]);\n\t\tbeginScene(label, title, line, titled);\n'],
)

// ---- 对话框的两种摆法（krc.tjs 里的 krcBox 等）。框架里要接上的几处

edit('system/KAGEnvironment.tjs', ['\tfunction setMessageStyle(name)\n\t{\n', '\tfunction setMessageStyle(name)\n\t{\n\t\tname = krcStyleName(messageStyle, name) if typeof global.krcStyleName != "undefined"; // KR Creator\n'], [/(function afterline\(elm\) \{\n\t\tif \(!skipNoDisp\) \{\n)/, '$1\t\t\tglobal.krcLineDone = true; // KR Creator\n'])
edit('system/MessageLayer.tjs', [/(function processName\(text=""\) \{\s*storeRedrawTextState\("processName", text\);\n)/, '$1\t\tif (typeof global.krcInlineName != "undefined" && krcInlineName(this, text)) return; // KR Creator\n'])
edit(
  'system/MainWindow.tjs',
  ['\t\ttagHandlers.er(%[]);\n\t\tpendingFonts.clear();', '\t\ttagHandlers.er(%[]) if typeof global.krcNextLine == "undefined" || !krcNextLine(current); // KR Creator\n\t\tpendingFonts.clear();'],
  [/(\n\tr : function\(elm\)\s*\{\s*if \(skipNoDisp\) \{ return 0;\t\}\n)/, '$1\t\tif (typeof global.krcSkipReturn != "undefined" && krcSkipReturn()) return 0; // KR Creator\n'],
)
// 引擎按放大前的小窗口居中，直接放大后右下大半会在屏幕外；第一次打开时按画面大小重新居中。
// 这时窗口还没显示，量不出标题栏和菜单，按 100 像素留（150% 缩放也够）；放不下就先缩到 3/4
edit('system/MainWindow.tjs', [
  /\t\t\t\/\/ Adjust window position\s*\n/,
  (all) => `\t\t\tif (ismain && scflags.windowLeft === void && System.getArgument("-restorewindowpos") != "no") { // KR Creator
				if (numer == denom && (pw > desktop.w || ph + 100 > desktop.h)) setZoom(numer = 3, denom = 4);
				w = pw * numer \\ denom, h = ph * numer \\ denom;
				x = desktop.x + Math.max(0, (desktop.w - w) \\ 2);
				y = desktop.y + Math.max(40, (desktop.h - h) \\ 2);
			}
${all}`,
])
edit('system/SelectLayer.tjs', [
  /(function getSelectPositions\(count\) \{\n)/,
  '$1\t\tif (typeof global.krcChoicePlaces != "undefined") {\n\t\t\tvar places = krcChoicePlaces(count); // KR Creator\n\t\t\tif (places !== void) return places;\n\t\t}\n',
], ['var dx = (width-tw)>>1;', 'var dx = typeof global.krcSettings != "undefined" && krcSettings.textChoices ? kag.fore.messages[0].marginL : (width-tw)>>1; // KR Creator'])
// 读档、回看到一页中间时，把这一页前面的几句也排回来
edit(
  'system/KAGEnvPlayer.tjs',
  ['\t\t\tfreshMessage = false;\n\t\t\t// the backlog line', '\t\t\tredrawPage(getHistoryCount() - 1) if !(flag & TEXTFLAG_CONT) && freshMessage && krcFull(); // KR Creator\n\t\t\tfreshMessage = false;\n\t\t\t// the backlog line'],
  ['page.unshift(%[text:scnTextIn(at), rs:rs + pendingRs]);', 'page.unshift(%[text:scnTextIn(at), rs:rs + pendingRs, named:!(aFlag & TEXTFLAG_CONT)]);'],
  ['if (!(aFlag & TEXTFLAG_CONT)) break; // it opened the window', 'if (!(aFlag & TEXTFLAG_CONT) && !krcFull()) break; // it opened the window'],
  ['\t\t\temitText(e.text, i == 0, true);', '\t\t\taddTag(nameTag(e.text, false)) if i > 0 && e.named;\n\t\t\temitText(e.text, i == 0, true);\n\t\t\taddTagSimple("afterline") if krcFull();'],
)

// ---- 演出设定和宏

const env = readFileSync(join(sample, 'data/main/envinit.tjs'), 'utf8')
const cut = env.search(/^[ \t]*\/\/ Character definition information/m)
if (cut < 0) throw new Error('envinit.tjs 的结构变了')
/** 清空 "名字" => %[ … ] 里的内容。 */
function empty(text: string, name: string): string {
  const start = text.indexOf(`"${name}" => %[`)
  if (start < 0) throw new Error(`envinit.tjs 里没有 ${name}`)
  let i = text.indexOf('[', start)
  const open = i
  for (let depth = 0; i < text.length; i++) {
    if (text.startsWith('//', i)) i = text.indexOf('\n', i)
    else if (text[i] === '"') i = text.indexOf('"', i + 1)
    else if (text[i] === '[') depth++
    else if (text[i] === ']' && --depth === 0) break
  }
  return text.slice(0, open + 1) + text.slice(i)
}
write('main/envbase.tjs', empty(env.slice(0, cut), 'stages') + '\t"characters" => %[],\r\n]\r\n')
if (/bg01/.test(read('main/envbase.tjs'))) throw new Error('envbase.tjs 里还有示例背景')
for (const f of ['krc.tjs', 'custom.tjs', 'custom_world.tjs']) write(`main/${f}`, bom + own(f).replace(/\r?\n/g, '\r\n'))

cpSync(join(sample, 'data/scenario/parsermacro.ks'), join(out, 'scenario/parsermacro.ks'))
cpSync(join(sample, 'data/scenario/macro.ks'), join(out, 'scenario/macro.ks'))
edit('scenario/macro.ks', [/^\[position layer=message0 frame="messagewindow".*\]$/m, '[eval exp="krcPosition()"]'], [/^@return\s*$/m, '[call storage=krc_macro.ks]\r\n[call storage=custom_macro.ks]\r\n@return\r\n'], [/\[macro name=eyecatch\][\s\S]*?\[endmacro\]/, ''], [/\[macro name=demodone\][\s\S]*?\[endmacro\]/, ''])
for (const f of ['krc_macro.ks', 'custom_macro.ks']) write(`scenario/${f}`, bom + own(f).replace(/\r?\n/g, '\r\n'))
write('scenario/!scnlist.txt', '# 需要编译的剧本，由 KR Creator 生成\r\n')

// ---- 图

for (const r of RULES) {
  const b = drawSvg(ruleSvg(r))
  writeFileSync(join(out, 'rule', `${r}.png`), writePng(b))
}
writeFileSync(join(out, 'bgimage/krc_red.png'), writePng(drawSvg('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#d02030"/></svg>')))
// 设置画面：去掉多语言和逐个角色语音两栏
{
  const f = join(out, 'image/config_base.png')
  const b = readPng(readFileSync(f))
  const lav: Rgb = [166, 144, 255]
  fill(b, 304, 850, 612, 118, lav)
  fill(b, 1004, 590, 612, 378, lav)
  writeFileSync(f, writePng(b))
}

// 版本标记：作品里的和软件带的不一样时，打开作品会更新引擎文件；比软件的新就不让打开
{
  const hash = createHash('sha256')
  for (const e of readdirSync(out, { withFileTypes: true, recursive: true }).filter((x) => x.isFile()).map((x) => join(x.parentPath, x.name)).sort()) hash.update(e.slice(out.length)).update(readFileSync(e))
  // 占位图换了，旧作品里的也要跟着换
  for (const f of ART.map((x) => join(root, 'template-src/art', x[0])).filter((f) => existsSync(f))) hash.update(readFileSync(f))
  write('main/krc_version.txt', `${(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version}-${hash.digest('hex').slice(0, 16)}`)
}

// ---- 占位图：只在本机用，不进公开的源码和安装包，见 template-src/art/README.md。没有就用灰底加名字

for (const [from, to] of ART) if (existsSync(join(root, 'template-src/art', from))) cpSync(join(root, 'template-src/art', from), join(res, 'art', to))

// ---- 默认外观，事先画好

{
  const box = mkdtempSync(join(tmpdir(), 'krc-look-'))
  for (const d of ['image', 'system', 'main']) mkdirSync(join(box, d))
  applyTheme(newProject(''), out, box)
  // 标题画面上有作品名，每部作品自己画
  rmSync(join(box, 'image/title.png'))
  cpSync(box, join(res, 'look'), { recursive: true })
  rmSync(box, { recursive: true })
}

// ---- 引擎和导出工具

mkdirSync(join(res, 'engine'), { recursive: true })
for (const f of ['krkrz.exe', 'SDL3.dll', 'plugin', 'licenses', 'license.txt']) cpSync(join(vendor, 'engine', f), join(res, 'engine', f), { recursive: true })
mkdirSync(join(res, 'release/engines'), { recursive: true })
cpSync(join(vendor, 'release-tool/kagex-release.exe'), join(res, 'release/kagex-release.exe'))
// extNagano 由旧 DLL 反编译复原，来历特殊，不随软件分发；框架缺了它会改用淡化
const NOT_SHIPPED = 'plugin/extNagano.dll'
rmSync(join(res, 'engine', NOT_SHIPPED))
const box = mkdtempSync(join(tmpdir(), 'krc-engine-'))
execFileSync('C:/Windows/System32/tar.exe', ['-xf', join(vendor, 'dl/engine.zip'), '-C', box])
rmSync(join(box, NOT_SHIPPED))
zipFolder(box, '', join(res, 'release/engines/kagex_engine_windows.zip'))
rmSync(box, { recursive: true })

const size = (d: string): number => readdirSync(d, { withFileTypes: true, recursive: true }).reduce((n, e) => n + (e.isFile() ? statSync(join(e.parentPath, e.name)).size : 0), 0)
for (const d of ['template', 'look', 'engine', 'release', 'fonts']) console.log(d.padEnd(10), (size(join(res, d)) / 1e6).toFixed(1), 'MB')
