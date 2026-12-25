// 截几张系统界面，人工看中文是否完整
import { join, resolve } from 'node:path'
import { Engine } from './engine.ts'
import { makeProject } from './make-project.ts'
const root = resolve(import.meta.dirname, '..')
const work = join(root, 'spike/.work')
const dir = join(work, '测试 作品 B')
makeProject(join(root, 'vendor'), dir)
const eng = new Engine(join(dir, 'krkrz.exe'), join(dir, 'data'), join(work, '运行 记录 B'), { visible: true })
try {
  await eng.until('引擎启动', 'typeof global.kag == "Object" && kag !== void && typeof global.world_object == "Object" && kag.conductor.curStorage != ""')
  for (const [name, ks, label] of [['标题', 'title.ks', ''], ['设置', 'config.ks', ''], ['存档', 'save.ks', '']]) {
    await eng.tjs(`kag.process('${ks}', '${label}'); return 1;`)
    await new Promise((r) => setTimeout(r, 2500))
    await eng.shot(join(work, `界面-${name}.png`))
    console.log(name, await eng.tjs('return kag.conductor.curStorage + " stable=" + kag.inStable;'))
  }
} finally {
  console.log('错误', eng.errors().slice(0, 5), eng.modals.slice(0, 3))
  await eng.stop()
}
