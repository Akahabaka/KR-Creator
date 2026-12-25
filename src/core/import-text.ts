// 把写好的稿子变成剧本：认出“栞：你好”这样的对白和场景分隔。
export interface DraftLine {
  speaker: string | null
  /** 写成【栞/？？？】时，画面上显示的名字。 */
  display?: string
  text: string
  /** 认出说话人之前的原文，一行或两行。不当成人名时照它还原。 */
  raw?: string[]
}
export interface DraftScene {
  title: string
  lines: DraftLine[]
}
export interface Draft {
  scenes: DraftScene[]
  /** 认出来的说话人和出现次数，从多到少。 */
  speakers: { name: string; count: number }[]
}

const NAME = '[^\\s：:，。！？、；,.!?;“”"「」『』（）()【】\\[\\]…—\\-]{1,10}'
// 空白都限了个数：整篇排版用的长串空格会让不限个数的写法慢到卡住
const SPEECH = new RegExp(`^(${NAME})\\s{0,4}([（(][^）)]{0,40}[）)])?\\s{0,4}[：:]\\s{0,4}(\\S.*)$`)
const BRACKET = /^【([^】/]{1,10})(?:\/([^】]*))?】(.*)$/
const QUOTED = new RegExp(`^(${NAME})\\s{0,4}([「『“].*[」』”])$`)
const NUMBER = '[0-9０-９零〇一二三四五六七八九十百千两]+'
/**
 * “第三章 归途”“# 天台”“场景 2：雨夜”。后面没隔开的只认“第三章归途”“第一幕…”“第一话…”，
 * 像“第一场雪落下来了”“第二节课下课了”是句子。标题也不会以句号、叹号这些收尾。
 */
const HEADING = new RegExp(`^(?:#+\\s{0,4}(.+)|(第\\s?${NUMBER}\\s?(?:[章幕场节回话](?:[\\s：:、·—-].*)?|[章幕话].+))|(?:场景|SCENE)\\s?[0-9０-９一二三四五六七八九十]*\\s?[：:]\\s?(.+))$`, 'i')
const SENTENCE_END = /[。！？!?…」』”，,；;]$/
const BREAK = /^(?:[*＊]\s?){3,}$|^(?:[-—=＝~～]\s?){3,}$/
/** 常见的“词：”开头，不是人名。 */
const NOT_NAMES = new Set(['时间', '地点', '人物', '场景', '背景', '注', '备注', '旁白', 'BGM', 'bgm', '音乐', '音效', 'CG', '注意', '标题', '作者', 'http', 'https'])

/** 像“规则：”“牌子上写着：”这样的开头，多半不是谁在说话。 */
const NOT_SPEAKER = /^(?:规则|提示|公告|通知|内容|结果|结论|答案|问题|原因|目标|任务|日期|天气|收件人|发件人|第[一二三四五六七八九十]|其[一二三四五]|例如|比如|也就是说|换句话说)$|.[说道问答喊叫想着是了的有]$|[，。！？]/

/** “12:30”里的 12 也不是人名。 */
const likeName = (s: string) => !NOT_NAMES.has(s) && !/^[0-9０-９]+$/.test(s)

/** 旁白开头的“名字：”。不像人名就返回 null。 */
export function speakerIn(text: string): { name: string; rest: string } | null {
  const m = new RegExp(`^(${NAME})[：:](?!//)`).exec(text)
  if (!m || !likeName(m[1]) || NOT_SPEAKER.test(m[1])) return null
  return { name: m[1], rest: text.slice(m[0].length).trimStart() }
}

/** 认出每一行是谁说的。单独一行的【栞】，下一行就是这个人说的话。 */
function linesOf(rows: string[]): DraftLine[] {
  const out: DraftLine[] = []
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i]
    const plain = () => out.push({ speaker: null, text: line })
    const b = BRACKET.exec(line)
    if (b) {
      const [, name, display] = b
      const who = { speaker: ['旁白', '叙述'].includes(name) ? null : name, ...(display ? { display } : {}) }
      const text = b[3].trim()
      if (text) out.push({ ...who, text, raw: [line] })
      else if (rows[i + 1] && !BRACKET.test(rows[i + 1]) && !SPEECH.test(rows[i + 1])) out.push({ ...who, text: rows[++i], raw: [line, rows[i]] })
      else plain()
      continue
    }
    const m = SPEECH.exec(line)
    const q = m ? null : QUOTED.exec(line)
    const name = (m ?? q)?.[1]
    if (!name || !likeName(name)) {
      const told = m && ['旁白', '叙述'].includes(m[1])
      if (told) out.push({ speaker: null, text: m[3] })
      else plain()
    } else if (m) out.push({ speaker: name, text: (m[2] ?? '') + m[3], raw: [line] })
    else out.push({ speaker: name, text: q![2], raw: [line] })
  }
  return out
}
const rowsOf = (source: string) => source.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).map((x) => x.trim()).filter(Boolean)
const speakersOf = (lines: DraftLine[]) => {
  const count = new Map<string, number>()
  for (const l of lines) if (l.speaker !== null) count.set(l.speaker, (count.get(l.speaker) ?? 0) + 1)
  return [...count].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count)
}

export function draftOf(source: string): Draft {
  const parts: { title: string; rows: string[] }[] = [{ title: '', rows: [] }]
  for (const line of rowsOf(source)) {
    const h = line.length <= 40 && !SENTENCE_END.test(line) ? HEADING.exec(line) : null
    const title = h ? (h[1] ?? h[2] ?? h[3]).trim() : BREAK.test(line) ? '' : null
    const cur = parts.at(-1)!
    if (title === null) cur.rows.push(line)
    // “第一章”下面紧跟着“第一场”，两个都留在标题里
    else if (!cur.rows.length) cur.title = [cur.title, title].filter(Boolean).join(' ')
    else parts.push({ title, rows: [] })
  }
  const scenes = parts.filter((x) => x.rows.length).map((x, i): DraftScene => ({ title: x.title || `场景 ${i + 1}`, lines: linesOf(x.rows) }))
  return { scenes, speakers: speakersOf(scenes.flatMap((s) => s.lines)) }
}
/** 粘贴进一场里的稿子：不分场，每一行都留着。 */
export function pasteOf(source: string): { lines: DraftLine[]; speakers: Draft['speakers'] } {
  const lines = linesOf(rowsOf(source))
  return { lines, speakers: speakersOf(lines) }
}

/** 不当成说话人的名字，整句按原文还原成旁白。 */
export const applyTo = (lines: DraftLine[], keep: Set<string>): DraftLine[] =>
  lines.flatMap(({ raw, ...l }) => (l.speaker === null || keep.has(l.speaker) ? [l] : (raw ?? [l.text]).map((text) => ({ speaker: null, text }))))
export const applySpeakers = (d: Draft, keep: Set<string>): DraftScene[] => d.scenes.map((s) => ({ ...s, lines: applyTo(s.lines, keep) }))
