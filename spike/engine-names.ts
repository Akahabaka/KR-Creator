// 从引擎里导出全部指令名，写进 src/core/engine-names.ts。换引擎版本后跑一次。用法：node spike/engine-names.ts
import { rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { addShiori, newProject } from '../src/core/project.ts'
import { Engine } from '../src/main/engine.ts'
import { setFonts } from '../src/main/imaging.ts'
import { createProject, renderAll, sampleFaces, saveProject } from '../src/main/project.ts'

const root = resolve(import.meta.dirname, '..')
const template = join(root, 'resources/template')
const dir = join(root, 'spike/.work/指令名')
rmSync(dir, { recursive: true, force: true })
setFonts(join(root, 'resources/fonts'))
createProject(dir, '指令名', template)
const p = addShiori(newProject('指令名'), sampleFaces(dir, template))
saveProject(dir, p)
renderAll(dir, p, template)
const eng = new Engine({ exe: join(root, 'resources/engine/krkrz.exe'), data: join(dir, 'data'), work: join(dir, '.krc/probe'), mute: true, bounds: { x: 40, y: 60, width: 640, height: 360 } })
writeFileSync(join(eng.previewDir, 'ch1.ks'), '\ufeff*a|试\r\n[initscene]\r\n[栞 水手服 居中]\r\n起点。\r\n[结束作品]\r\n')
await eng.play('ch1.ks', '*a', 0)
const got = new Set<string>()
for (const from of [
  'kag.tagHandlers',
  ...['envCommands', 'times', 'positions', 'actions', 'transitions', 'emotions', 'stages', 'characterInits'].map((x) => `world_object.env.${x}`),
  'world_object.env.envinfo.layers', 'world_object.env.stage.stageCommands', 'world_object.env.event.layerCommands', 'world_object.env.bgm.bgmcommands',
  ...['charCommands', 'commands', 'ignorecommands'].map((x) => `world_object.env.getCharacter("栞").${x}`),
  ...['exCharCommands', 'eyeLipCommands'].map((x) => `global.KAGEnvCharacter.${x}`), 'global.KAGEnvLayer._layerCommands', 'global.KAGEnvLayer.layerCommands', 'global.KAGEnvImage.commands',
]) {
  const keys = await eng.tjs(`var d; try { d = ${from}; } catch (e) { return ""; } if (d === void) return ""; var a = [], k = []; a.assign(d); for (var i = 0; i < a.count; i += 2) k.add(a[i]); return k.join(" ");`)
  const names = keys.split(' ').filter((x) => /^[a-z][\w-]*$/i.test(x))
  console.log(from, names.length)
  for (const n of names) got.add(n.toLowerCase())
}
await eng.stop()
// 写在分派代码里、不在表里的
for (const n of ['new', 'noconvdress', 'facediff', 'newlay', 'newlayer', 'char', 'charname', 'env', 'stage', 'event', 'bgm', 'se', 'all', 'macro', 'endmacro', 'iscript', 'endscript', 'if', 'else', 'elsif', 'endif', 'ignore', 'endignore', 'true', 'false', 'trans', 'cond', 'name', 'tagname', 'target', 'voice', 'nextvoice', 'vol', 'pan', 'sync', 'time']) got.add(n)
writeFileSync(join(root, 'src/core/engine-names.ts'), `// 由 spike/engine-names.ts 从引擎里导出，不要手改。角色、背景、表情和 CG 叫这些名字，引擎会当成指令。
export const ENGINE_NAMES = new Set(
  '${[...got].sort().join(' ')}'.split(' '),
)
`)
console.log('共', got.size)
rmSync(dir, { recursive: true, force: true })
