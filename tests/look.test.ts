// 事先画好的默认外观（resources/look）和现画的一样。改了 plain.ts 却忘了重新生成模板时，这里会发现。
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { newProject } from '../src/core/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { applyTheme } from '../src/main/theme.ts'

const res = resolve(import.meta.dirname, '../resources')

test('事先画好的默认外观和现画的一样', { skip: !existsSync(join(res, 'look')) }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '外观 测试 '))
  try {
    cpSync(join(res, 'template'), join(box, 'template'), { recursive: true })
    const draw = (template: string, name: string) => {
      const data = join(box, name)
      for (const d of ['image', 'system', 'main']) mkdirSync(join(data, d), { recursive: true })
      applyTheme(newProject('标题'), template, data)
      return data
    }
    const [fresh, ready] = [draw(join(box, 'template'), '现画'), draw(join(res, 'template'), '画好')]
    const list = (d: string) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name).slice(d.length)).sort()
    assert.deepEqual(list(ready), list(fresh))
    for (const f of list(fresh)) assert.ok(readFileSync(join(ready, f)).equals(readFileSync(join(fresh, f))), f)
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})
