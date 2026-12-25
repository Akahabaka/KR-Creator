// 导出源码时放进工程的说明、语法手册和 VS Code 配置。剧本扩展、代码片段和手册都从标签词典生成。
import { DISTANCES, POSITIONS } from './names.ts'
import type { Project } from './project.ts'
import { GROUPS, LISTED, paramRows, type Ctx, type Entry } from './tags.ts'

/** 剧本扩展的编号，写进推荐列表后 VS Code 会问要不要装。 */
const EXTENSION = 'kr-creator.kag-script'
/** 引擎编译剧本失败时在日志里写的一行。 */
export const SCRIPT_ERROR = 'Scenario conversion error:([^()]+)\\((\\d+)\\):\\s*(.*)$'
/** 剧本能编译，但有引擎不认识的写法，比如角色没有这个表情。 */
export const SCRIPT_WARNING = 'scn: warning: ([^()]+)\\((\\d+)\\):\\s*(.*)$'
/** 运行时才带上的开关：打包后的游戏没有它，玩家看不到“调试”菜单。 */
export const DEBUG_MENU: [string, string] = [';debugMenu.visible = false;', ';debugMenu.visible = System.getArgument("-debugmenu") == "yes";']

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n'
const bat = (...lines: string[]) => ['@echo off', 'chcp 65001 >nul', 'cd /d "%~dp0"', ...lines, ''].join('\r\n')

// ------------------------------------------------------------------ 剧本扩展：给 .ks 上色

// 标签都写在一行里，少了右括号也只影响这一行
const TAG = {
  patterns: [
    { match: '([^\\s=\\[\\]"\']+)(?=\\s*=)', name: 'entity.other.attribute-name.kag' },
    { begin: '"', end: '"|(?=$)', name: 'string.quoted.double.kag' },
    { begin: "'", end: "'|(?=$)", name: 'string.quoted.single.kag' },
    { match: '(?<==)[^\\s\\]"\']+', name: 'string.unquoted.kag' },
    { match: '[^\\s=\\[\\]"\']+', name: 'constant.other.option.kag' },
  ],
}
const NAME = '([^\\s\\[\\]="\']+)'
const grammar = {
  scopeName: 'source.kag',
  patterns: [
    { match: '^\\s*;.*$', name: 'comment.line.semicolon.kag' },
    { match: '^\\*.*$', name: 'markup.heading.kag' },
    { begin: '^\\s*(?:\\[iscript\\]|@iscript\\b).*$', end: '^\\s*(?:\\[endscript\\]|@endscript\\b)', beginCaptures: { 0: { name: 'entity.name.tag.kag' } }, endCaptures: { 0: { name: 'entity.name.tag.kag' } }, contentName: 'meta.embedded.block.tjs source.js', patterns: [{ include: 'source.js' }] },
    { begin: `^\\s*(@)${NAME}`, end: '$', beginCaptures: { 1: { name: 'punctuation.definition.tag.kag' }, 2: { name: 'entity.name.tag.kag' } }, patterns: TAG.patterns },
    { match: '^(【)([^】/]*)(?:(/)([^】]*))?(】)', captures: { 1: { name: 'punctuation.definition.name.kag' }, 2: { name: 'entity.name.function.kag' }, 3: { name: 'punctuation.definition.name.kag' }, 4: { name: 'variable.kag' }, 5: { name: 'punctuation.definition.name.kag' } } },
    { match: '\\[\\[', name: 'constant.character.escape.kag' },
    { begin: `(\\[)\\s*${NAME}`, end: '\\]|$', beginCaptures: { 1: { name: 'punctuation.definition.tag.kag' }, 2: { name: 'entity.name.tag.kag' } }, endCaptures: { 0: { name: 'punctuation.definition.tag.kag' } }, patterns: TAG.patterns },
  ],
}
const extension = {
  'package.json': json({
    name: EXTENSION.split('.')[1],
    publisher: EXTENSION.split('.')[0],
    displayName: 'KAG 剧本',
    description: '给吉里吉里（krkr）的 .ks 剧本上色。',
    version: '0.1.0',
    license: 'MIT',
    engines: { vscode: '^1.89.0' },
    contributes: {
      languages: [{ id: 'kag', aliases: ['KAG 剧本'], extensions: ['.ks'], configuration: './language.json' }],
      grammars: [{ language: 'kag', scopeName: grammar.scopeName, path: './kag.tmLanguage.json', embeddedLanguages: { 'meta.embedded.block.tjs': 'javascript' } }],
    },
  }),
  'README.md': '# KAG 剧本\n\n给吉里吉里（krkr）的 `.ks` 剧本上色，随 KR Creator 导出的源码一起放在工程里。\n',
  'language.json': json({
    comments: { lineComment: ';' },
    brackets: [['[', ']'], ['【', '】']],
    autoClosingPairs: [{ open: '[', close: ']' }, { open: '【', close: '】' }, { open: '"', close: '"' }],
    surroundingPairs: [['[', ']'], ['"', '"']],
  }),
  'kag.tmLanguage.json': json(grammar),
}

// ------------------------------------------------------------------ 代码片段

const plain = (s: string) => s.replace(/[\\$}]/g, '\\$&')
const pick = (n: number, list: string[]) => `\${${n}|${list.map((x) => x.replace(/[\\,|]/g, '\\$&')).join(',')}|}`
/** 要作者自己填的地方留成空，按 Tab 依次填；例子里的名字这部作品里不一定有。 */
const BLANKS: Record<string, string> = {
  choice: '[seladd text="${1:选项一}" target=${2:*场景编号}]\n[seladd text="${3:选项二}" target=${4:*场景编号}]\n[select]',
  jump: '[jump target=${1:*场景编号}]',
  elsif: '[elsif exp="${1:条件}"]',
  ruby: '[ruby text="${1:读音}"]',
  macro: '[macro name=${1:指令名}]$0[endmacro]',
  iscript: '[iscript]\n$0\n[endscript]',
  layer: '[newlay name=${1:图层名} file=${2:图片名} level=6 xpos=0 ypos=0 zoom=100 trans=normal time=500]',
  trans: '[begintrans]\n$0\n[endtrans trans="淡化"]',
}
/** 作品里还没有对应的素材或数值时用的。 */
const MISSING: Record<string, string> = {
  char: '[${1:角色名} ${2:表情} 居中]',
  bg: '[${1:背景名} 白天 trans="淡化"]',
  ev: '[ev file="${1:CG 名}" trans="淡化"]',
  bgm: '[bgm play="${1:音乐名}"]',
  se: '[se play="${1:音效名}"]',
  set: '[eval exp="f.${1:数值名} += 1"]',
}
function snippetOf(e: Entry, ctx: Ctx): string {
  if (BLANKS[e.id]) return BLANKS[e.id]
  if (e.inline && e.closing) return `[${e.names[0]}]\${1:文字}${e.closing}`
  const text = e.insert ? e.insert(ctx) : e.example
  return text ? plain(text) : (MISSING[e.id] ?? plain(e.example))
}
function snippets(ctx: Ctx) {
  const out: Record<string, { prefix: string[]; body: string[]; description: string }> = {}
  // 触发词带上一对括号：先打了 [ 再选，连编辑器自动补的 ] 一起换掉，不会多出一层；不打括号也认得出来
  for (const e of LISTED) out[`${GROUPS[e.group]}：${e.title}`] = { prefix: [...new Set([e.title, ...e.names])].map((x) => `[${x}]`), body: snippetOf(e, ctx).split('\n'), description: e.summary }
  for (const c of ctx.project.characters) {
    out[`${c.name}说话`] = { prefix: [c.name, `【${c.name}】`], body: [`【${plain(c.name)}】$0`], description: `${c.name}的一句台词` }
    out[`${c.name}上场或换表情`] = { prefix: [`[${c.name}]`], body: [`[${plain(c.name)} ${pick(1, c.faces.map((f) => f.name))} ${pick(2, POSITIONS.map((x) => x.name))}]`], description: `${c.name}的表情和位置` }
  }
  return out
}

// ------------------------------------------------------------------ 说明和手册

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
const list = (names: string[]) => names.join('、') || '还没有'
function handbook({ project: p, sounds }: Ctx): string {
  const groups = (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => {
    const items = LISTED.filter((e) => e.group === g).map((e) => {
      const rows = paramRows(e)
      return [
        `### ${e.title}`,
        // 这里没有软件替作者补开头
        e.summary + (e.id === 'initscene' ? '每个剧本文件的第一个场景都要以它开头。' : (e.detail ?? '')),
        '```\n' + e.example + '\n```',
        rows.length ? ['| 参数 | 说明 |', '|---|---|', ...rows.map(([k, v]) => `| ${cell(k)} | ${cell(v)} |`)].join('\n') : '',
      ].filter(Boolean).join('\n\n')
    })
    return `## ${GROUPS[g]}\n\n${items.join('\n\n')}`
  })
  return `# 语法手册

剧本是 \`data/scenario\` 里的 \`.ks\` 文件，一行一句：

\`\`\`
*s_7f3a|放学后
; 分号开头的是注释，玩家看不到
[栞 微笑 居中]
【栞】你还没回去吗？
没有名字的一行是旁白。
【栞/？？？】斜杠后面是玩家看到的名字。
\`\`\`

星号开头的一行是一个场景：\`|\` 前面是编号，跳转时写它；后面是标题。写好的编号不要改，存档靠它认位置。

下面例子里的栞、教室、*s_7f3a 这些只是示范，换成下表里的名字和你自己的场景编号。

## 这部作品里的名字

| 种类 | 名字 |
|---|---|
${p.characters.map((c) => `| 角色 ${cell(c.name)} | ${cell(list(c.faces.map((f) => f.name)))} |`).join('\n')}${p.characters.length ? '\n' : ''}| 背景 | ${cell(list(p.backgrounds.map((b) => b.name)))} |
| CG | ${cell(list(p.pictures.map((c) => c.name)))} |
| 音乐 | ${cell(list(sounds.bgm))} |
| 音效 | ${cell(list(sounds.se))} |
| 数值 | ${cell(list(p.values.map((v) => `f.${v.name}`)))} |
| 位置 | ${POSITIONS.map((x) => x.name).join('、')} |
| 远近 | ${DISTANCES.map((x) => x.name).join('、')} |

${groups.join('\n\n')}
`
}

const readme = (p: Project) => `# ${p.title}

这是用 KR Creator 导出的完整源码，引擎和打包工具都在里面，不装别的东西也能改、能玩、能发布。

## 开始

1. 用 VS Code 打开这个文件夹。
2. 右下角问要不要安装推荐的扩展“KAG 剧本”（英文界面是 Install），点安装，再点信任，剧本就有颜色了。扩展就在这个文件夹里，不用联网。
   没弹出来的话，在扩展面板的搜索框输入 \`@recommended\` 就能看到。不信任这个文件夹，VS Code 就不让运行游戏。
3. 按 \`Ctrl+Shift+B\` 运行游戏，\`F5\` 也行。
4. 想知道剧本有没有写错，点菜单“终端 > 运行任务”（英文界面是 Terminal > Run Task），选“检查剧本”。写错的行会列在“问题”面板里，点一下就到那里。
   它查得出没写完的括号、没收尾的“如果”、角色没有的表情。角色名、场景编号和素材名写错查不出来，要玩到那里才知道；想全查一遍，用 KR Creator 打开这个文件夹，点“体检”。

用别的编辑器也行：双击 \`运行游戏.bat\` 运行，双击 \`打包.bat\` 打包。

这个文件夹可以搬到别处，但路径里不能有 \`&\`，引擎会读不到文件。

## 写剧本

- 打开 \`data/scenario\` 里的 \`${p.chapters[0]?.file ?? 'ch1.ks'}\`，一行就是一句。写法都在 [语法手册](语法手册.md) 里。
- 输入角色名、“背景”“音乐”“选项”这些词，会提示完整的写法；没有提示时按 \`Ctrl+空格\`。在台词中间要先打 \`[\` 再输入，比如 \`[停顿\`。
- 想加一章，就在 \`data/scenario\` 里新建一个 \`.ks\` 文件，再到 \`!scnlist.txt\` 里添一行文件名。每个文件至少要有一个场景，第一个场景以 \`[initscene]\` 开头；每一场都要用 \`[jump …]\`、选项或 \`[结束作品]\` 收尾。
- 改完存盘，在游戏窗口的“调试”菜单里点“重新读取剧本”，不用关掉重开。点“在编辑器里打开这一行”会跳到正在演的那一行。

## 文件都在哪

| 位置 | 是什么 |
|---|---|
| \`data/scenario/*.ks\` | 剧本 |
| \`data/scenario/custom_macro.ks\` | 自己的指令 |
| \`data/main/custom.tjs\` | 自己的 TJS 代码 |
| \`data/main/custom_world.tjs\` | 自己的位置、动作和转场 |
| \`data/main/envinit.tjs\` | 角色、背景和演出的设定 |
| \`data/main/Config.tjs\` | 窗口、文字和存档的设定 |
| \`data/main/*.ks\` | 标题、存读档、设置这些界面 |
| \`data/system\` | KAGEX 框架，一般不用动 |
| \`data/fgimage\`、\`bgimage\`、\`evimage\` | 立绘、背景、CG |
| \`data/bgm\`、\`sound\`、\`voice\` | 音乐、音效、语音 |
| \`release.json\` | 打包设定：图标、程序属性里的名字和版本号。游戏里显示的名字在 \`krc_settings.tjs\` 和 \`Config.tjs\`，版本号在 \`first.ks\`，都在 \`data/main\` |
| \`engine\`、\`tools\` | 引擎和打包工具 |

## 打包给玩家

双击 \`打包.bat\`，约半分钟，成品在 \`release\` 文件夹里。把里面以 \`windows\` 结尾的文件夹压缩后发出去就行，\`licenses\` 要一起带上。

## 回到 KR Creator

这是一份副本，在这里改的内容不会跑回原来的作品。想接着用 KR Creator 改这一份，就在它的起始页点“打开作品文件夹”，选这个文件夹。你新加的剧本文件会自动收成一章。

这几样归 KR Creator 管，在它里面改了设定就会重新生成，你手写的改动会没掉：

- \`data/main\` 里的 \`envinit.tjs\`、\`krc_settings.tjs\` 和几张 \`.csv\` 表
- \`data/main/Config.tjs\` 里的游戏标题、字号、粗体、行距和存档编号
- \`data/scenario\` 里的 \`krc_values.ks\` 和 \`!scnlist.txt\`

用更新版本的 KR Creator 打开时，\`data\` 里自带的界面和框架文件会换成新的，你改过的旧文件留在 \`.krc/replaced\`。剧本和三个 custom 开头的文件一直都是你的。

## 更多资料

- 引擎和框架：<https://github.com/krkren/kagex>
- 许可：\`licenses\` 和 \`engine/licenses\`
`

// ------------------------------------------------------------------ 整套文件

/** 要写进源码工程的文本文件，键是相对路径。 */
export function ideFiles(ctx: Ctx): Record<string, string> {
  const shell = { type: 'process', command: 'cmd.exe', options: { cwd: '${workspaceFolder}' }, presentation: { panel: 'dedicated', clear: true, showReuseMessage: false } }
  const problemMatcher = [
    { owner: 'kag', regexp: SCRIPT_ERROR, severity: 'error' },
    { owner: 'kag-warning', regexp: SCRIPT_WARNING, severity: 'warning' },
  ].map(({ owner, regexp, severity }) => ({ owner, severity, source: '剧本', fileLocation: ['relative', '${workspaceFolder}/data/scenario'], pattern: { regexp, file: 1, line: 2, message: 3 } }))
  return {
    'README.md': readme(ctx.project),
    '语法手册.md': handbook(ctx),
    '运行游戏.bat': bat('engine\\krkrz.exe "%cd%\\data" "-datapath=%cd%/savedata/" -debugmenu=yes "-editor=cmd /c code --goto %%f:%%l" %* 2>&1 | findstr /v TVP_PLUGIN_NAME'),
    '打包.bat': bat(
      'set "KAGEX_RELEASE_CACHE=%cd%\\tools\\cache"',
      'tools\\kagex-release.exe --cli build release.json --platform=windows "--engines=%cd%\\tools\\engines"',
      'if errorlevel 1 goto bad',
      'for /d %%d in (release\\*-windows) do copy /y licenses\\* "%%d\\licenses\\" >nul',
      'echo.',
      'echo 打包好了，成品在 release 文件夹里。',
      'goto end',
      ':bad',
      'set failed=1',
      'echo.',
      'echo 没有打包成功，原因写在上面。',
      ':end',
      'if "%1"=="" pause',
      'if defined failed exit /b 1',
    ),
    '.gitignore': ['savedata/', 'release/', 'tools/cache/', '.krc/', '*.scn', '*.tmp~', ''].join('\n'),
    '.vscode/settings.json': json({
      'files.associations': { '*.tjs': 'javascript' },
      'javascript.validate.enable': false,
      'files.exclude': { '**/*.scn': true },
      'search.exclude': { engine: true, tools: true, release: true, savedata: true, 'data/system': true },
      'editor.wordWrap': 'on',
      // 选中提示时把自动补的 ] 一起换掉；中文整句会被当成一个词，不拿来当提示
      '[kag]': { 'editor.suggest.insertMode': 'replace', 'editor.wordBasedSuggestions': 'off' },
      'editor.unicodeHighlight.ambiguousCharacters': false,
      'workbench.startupEditor': 'readme',
    }),
    '.vscode/tasks.json': json({
      version: '2.0.0',
      tasks: [
        { label: '运行游戏', ...shell, args: ['/c', '.\\运行游戏.bat'], group: { kind: 'build', isDefault: true }, problemMatcher },
        // 引擎只把全部剧本编译一遍，不开窗口
        { label: '检查剧本', ...shell, args: ['/c', '.\\运行游戏.bat', '-scncompile=all'], problemMatcher },
        { label: '打包成游戏', ...shell, args: ['/c', '.\\打包.bat', 'quiet'], problemMatcher: [] },
      ],
    }),
    '.vscode/launch.json': json({ version: '0.2.0', configurations: [{ name: '运行游戏', type: 'node-terminal', request: 'launch', cwd: '${workspaceFolder}', command: 'cmd.exe /c .\\运行游戏.bat' }] }),
    '.vscode/extensions.json': json({ recommendations: [EXTENSION] }),
    '.vscode/krkr.code-snippets': json(snippets(ctx)),
    ...Object.fromEntries(Object.entries(extension).map(([f, text]) => [`.vscode/extensions/kag-script/${f}`, text])),
  }
}
