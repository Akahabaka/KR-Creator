// 占位背景和 CG（用真实模板，在临时目录里）。画图慢，单独一个文件好和别的测试同时跑。
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { addBackground, addCharacter } from '../src/core/project.ts'
import { readImage, setFonts } from '../src/main/imaging.ts'
import { createProject, hasSample, renderAll, renderBackground, renderPicture, upgrade } from '../src/main/project.ts'

const res = resolve(import.meta.dirname, '../resources')
const skip = !existsSync(join(res, 'template'))

test('不带占位图的公开版本：灰底加名字，照样能新建和换外观', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 没图 '))
  try {
    const template = join(box, 'template')
    cpSync(join(res, 'template'), template, { recursive: true })
    assert.ok(!hasSample(template))
    const dir = join(box, '作品')
    let [p, c] = addCharacter(addBackground(createProject(dir, '作品', template).project, '天台')[0], '阿树')
    p = { ...p, pictures: [{ name: '约定' }], theme: { ...p.theme, id: 'kagex' } }
    renderAll(dir, p, template)
    const pixel = (f: string, x: number, y: number) => {
      const m = readImage(join(dir, 'data', f))
      return [...m.data.subarray((y * m.width + x) * 4, (y * m.width + x) * 4 + 4)]
    }
    const [day, eve, cg] = ['bgimage/b01_day.png', 'bgimage/b01_eve.png', 'evimage/约定.png'].map((f) => pixel(f, 300, 700).join())
    assert.equal(new Set([day, eve, cg]).size, 3)
    // 立绘是一块长方形，两边是空的
    const role = `fgimage/${c.id}_0_f01.png`
    assert.equal(pixel(role, 600, 700)[3], 255)
    assert.equal(pixel(role, 200, 700)[3], 0)
    assert.ok(existsSync(join(dir, 'data/image/title.png')))
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})

test('占位背景有白天和黄昏两张，换上自己的图就让位，升级时旧占位图会换掉', { skip }, () => {
  setFonts(join(res, 'fonts'))
  const box = mkdtempSync(join(tmpdir(), '作品 背景 '))
  try {
    const template = join(res, 'template')
    const dir = join(box, '作品')
    let p = addBackground(createProject(dir, '作品', template).project, '天台')[0]
    p = { ...p, pictures: [{ name: '约定' }] }
    const b = p.backgrounds[0]
    const at = (time: string) => join(dir, 'data/bgimage', `${b.id}_${time}.png`)
    const cg = join(dir, 'data/evimage/约定.png')
    renderBackground(dir, p, b, template)
    renderPicture(dir, p, '约定', undefined, template)
    const [day, eve, picture] = [at('day'), at('eve'), cg].map((f) => readFileSync(f))
    assert.ok(!day.equals(eve))
    assert.ok(!existsSync(at('ngt')), '夜晚没有图，由引擎调色')

    // 旧版本留下的占位图：没有黄昏，另两张也不一样
    rmSync(at('eve'))
    writeFileSync(at('day'), eve)
    writeFileSync(cg, eve)
    writeFileSync(join(dir, 'data/main/krc_version.txt'), 'old')
    upgrade(dir, p, template)
    assert.ok(readFileSync(at('day')).equals(day) && readFileSync(at('eve')).equals(eve) && readFileSync(cg).equals(picture))

    // 换上自己的白天图以后，不能留着占位的黄昏
    writeFileSync(join(dir, 'originals/我的天台.png'), picture)
    renderBackground(dir, p, { ...b, originals: { day: '我的天台.png' } }, template)
    assert.ok(!existsSync(at('eve')))
  } finally {
    rmSync(box, { recursive: true, force: true })
  }
})
