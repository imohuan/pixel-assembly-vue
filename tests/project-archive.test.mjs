import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { exportProjectArchive, importProjectArchive } from '../src/hooks/useProjectArchive.js'
import { createEmptyProject } from '../src/hooks/useProjectStore.js'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const buildProject = () => {
  const project = createEmptyProject('打包测试')
  project.canvases[0].assets.push({ id: 1, name: '素材A', width: 1, height: 1, dataUrl: PIXEL })
  project.canvases[0].objects.push({ id: 2, name: '图层B', x: 0, y: 0, z: 1, width: 1, height: 1, dataUrl: PIXEL })
  return project
}

test('导出 zip 内含 project.json 和独立图片文件', async () => {
  const bytes = await exportProjectArchive(buildProject())
  const entries = unzipSync(bytes)
  assert.ok(entries['project.json'])
  assert.ok(entries['assets/1.png'])
  assert.ok(entries['objects/2.png'])
  const manifest = JSON.parse(strFromU8(entries['project.json']))
  assert.equal(manifest.format, 'pixel-assembly-project')
  assert.equal(manifest.project.name, '打包测试')
  assert.equal(manifest.project.canvases[0].assets[0].dataUrl, '')
})

test('导出再导入后，结构和图片都完整还原', async () => {
  const bytes = await exportProjectArchive(buildProject())
  const project = importProjectArchive(bytes)
  assert.equal(project.canvases.length, 1)
  assert.equal(project.canvases[0].assets[0].name, '素材A')
  assert.equal(project.canvases[0].assets[0].dataUrl, PIXEL)
  assert.equal(project.canvases[0].objects[0].name, '图层B')
  assert.equal(project.canvases[0].objects[0].dataUrl, PIXEL)
})

test('导入后项目 id 和画布 id 重新生成，避免冲突', async () => {
  const original = buildProject()
  const bytes = await exportProjectArchive(original)
  const imported = importProjectArchive(bytes)
  assert.notEqual(imported.id, original.id)
  assert.notEqual(imported.canvases[0].id, original.canvases[0].id)
  assert.equal(imported.activeCanvasId, imported.canvases[0].id)
  assert.match(imported.name, /导入/)
})

test('不是项目文件时抛出明确错误', () => {
  assert.throws(() => importProjectArchive(new Uint8Array([1, 2, 3])), /压缩包|有效/)
})
