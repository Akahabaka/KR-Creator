// 现成角色栞和占位立绘（用真实模板，在临时目录里）。画图慢，单独一个文件好和别的测试同时跑。
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { addCharacter, addShiori, faceCode, SHIORI } from '../src/core/project.ts'
import { setFonts } from '../src/main/imaging.ts'
import { createProject, hasSample, renderCharacter, sampleFaces, upgrade } from '../src/main/project.ts'

const res = resolve(import.meta.dirname, '../resources')
const skip = !existsSync(join(res, 'template')) || !hasSample(join(res, 'template'))

test('现成角色栞有两张立绘，别的角色轮流用这两张占位，升级时旧占位图会换掉', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 栞 '))
  try {
    const template = join(res, 'template')
    const dir = join(box, '作品')
    let p = createProject(dir, '作品', template).project
    p = addShiori(p, sampleFaces(dir, template))
    p = addCharacter(p, '阿树')[0]
    const [shiori, other] = p.characters
    other.faces = other.faces.slice(0, 1)
    assert.equal(shiori.name, SHIORI)
    assert.deepEqual(shiori.faces.map((f) => f.name), ['水手服', '冬装'])
    for (const f of shiori.faces) assert.ok(existsSync(join(dir, 'originals', f.original!)))
    const image = (c: typeof shiori, f: string) => join(dir, 'data/fgimage', `${c.id}_0_${faceCode(c, f)}.png`)
    for (const c of p.characters) renderCharacter(dir, p, c, template)
    const [sailor, winter, holder] = [image(shiori, '水手服'), image(shiori, '冬装'), image(other, other.defaultFace)].map((f) => readFileSync(f))
    assert.ok(!sailor.equals(winter))
    assert.ok(!holder.equals(winter), '占位图上要有名牌')

    // 旧版本留下的占位图
    writeFileSync(join(dir, 'data/main/krc_version.txt'), 'old')
    rmSync(image(other, other.defaultFace))
    upgrade(dir, p, template)
    assert.ok(readFileSync(image(other, other.defaultFace)).equals(holder))
    assert.ok(readFileSync(image(shiori, '水手服')).equals(sailor))
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})
