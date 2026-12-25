// 测试用的两结局短篇。
import { addBackground, addCharacter, newProject, type Project } from '../src/core/project.ts'

export function storyProject(): Project {
  let p = newProject('放学后的天台')
  ;[p] = addCharacter(p, '小雪')
  ;[p] = addCharacter(p, '阿凛')
  ;[p] = addBackground(p, '教室')
  ;[p] = addBackground(p, '天台')
  p.pictures = [{ name: '夕阳下' }]
  p.values = [{ name: '小雪好感', kind: 'number', initial: 0 }]
  p.chapters = [{ file: 'ch1.ks', title: '第一章' }, { file: 'ch2.ks', title: '第二章' }]
  return p
}
export const CH1 = `*s_aaaa|放学后
[initscene]
[教室 黄昏 trans="淡化"]
[小雪 微笑 居中]
【小雪】你还没回去吗？
风吹起了窗帘。
[小雪 惊讶 吓一跳]
【小雪/？？？】生僻字也要能显示：龘靐齉爩。
[seladd text="一起走" target=*s_bbbb]
[seladd text="再待会儿" target=*s_cccc]
[select]

*s_bbbb|回家路上
[eval exp="f.小雪好感 += 3"]
[小雪 害羞 靠左]
[阿凛 平静 靠右]
【小雪】那就一起[大字]走吧[正常字]。
【阿凛】[抖字]等等我！[正常字]
[jump storage=ch2.ks target=*s_dddd]

*s_cccc|天台
[天台 夜晚 trans="圆形收拢"]
【小雪】那我先走了。
[小雪 退场]
[jump storage=ch2.ks target=*s_dddd]
`
export const CH2 = `*s_dddd|第二天早上
[initscene]
[教室 白天]
[小雪 平静 居中]
[if exp="f.小雪好感 >= 3"]
【小雪】早上好！
[jump target=*s_eeee]
[else]
【小雪】……早。
[endif]
坏结局。
[结束作品 name="擦肩而过"]

*s_eeee|好结局
[ev file="夕阳下" trans="淡化"]
【小雪】以后也一起走吧。
[结束作品 name="一起回家"]
`
