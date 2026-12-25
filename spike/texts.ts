// 开发用：看引擎怎么给一个场景的台词编号。
import { join, resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { saveChapter } from '../src/main/project.ts'
import { Engine } from './engine.ts'
const root = resolve(import.meta.dirname, '..')
const dir = join(root, 'spike/.work/作品 campus')
saveChapter(dir, 'ch1.ks', `*s_t|测试
[initscene]
【小雪】一个普通句子。
【小雪】A1[大字]A2[正常字]A3
【小雪】[抖字]B1[正常字]
C1[r]C2[ruby text="hàn"]汉C3
D1[l]D2
【小雪】[停顿]E1[停顿 time=100]E2[停顿]
[慢慢说]
F1[emb exp="f.x"]F2
[正常字]G1[wait time=200][大字]G2
旁白 H1[font size=60]H2[resetfont]
*s_u|下一个
I1
`, 'utf8-bom')
const eng = new Engine(join(root, 'resources/engine/krkrz.exe'), join(dir, 'data'), join(root, 'spike/.work/run-t'), { visible: true })
try {
  await eng.until('标题', 'typeof global.kag == "Object" && kag !== void && kag.conductor.curStorage == "title.ks" && kag.inStable')
  await eng.tjs(`world_object.initPlayer(); kag.process('ch1.ks', '*s_t'); return 1;`)
  await eng.until('开始', 'kag.clickWaiting')
  console.log(await eng.tjs(`var t = world_object.player.scenario.texts, s = ''; for (var i = 0; i < t.count; i++) { s += (i+1) + ' ' + t[i][0] + ' | ' + t[i][2] + ' | flags ' + t[i].count + "\\n"; } return s;`))
  console.log(await eng.tjs(`return kag.innerWidth + 'x' + kag.innerHeight + ' @' + kag.left + ',' + kag.top + ' screen ' + System.screenWidth + 'x' + System.screenHeight + ' zoom ' + (typeof kag.zoomNumer) + ' setInner ' + (typeof kag.setInnerSize) + ' top ' + (typeof kag.stayOnTop) + ' caption ' + kag.caption;`))
  console.log(await eng.tjs(`kag.setInnerSize(960,570); kag.setPos(40,60); kag.stayOnTop = true; return kag.innerWidth + 'x' + kag.innerHeight + '@' + kag.left + ',' + kag.top;`).catch(String))
} catch (e) { console.log(e) } finally { console.log(eng.errors(), eng.modals); await eng.stop() }
