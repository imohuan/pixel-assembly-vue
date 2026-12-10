import test from 'node:test'
import assert from 'node:assert/strict'
import {
  collectImageKeys,
  createEmptyCanvas,
  createEmptyProject,
  hydrateAssetImages,
  imageKeyForAsset,
  imageKeyForObject,
  loadProjects,
  normalizeCanvasForTest,
  saveProjects,
  syncAssetImages
} from '../src/hooks/useProjectStore.js'

const createMemoryStorage = () => {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    map
  }
}

test('新建项目自带一个画布', () => {
  const project = createEmptyProject('测试项目')
  assert.equal(project.canvases.length, 1)
  assert.equal(project.activeCanvasId, project.canvases[0].id)
  assert.equal(project.canvases[0].objects.length, 0)
})

test('画布 id 唯一且稳定', () => {
  const first = createEmptyCanvas('A')
  const second = createEmptyCanvas('B')
  assert.notEqual(first.id, second.id)
  assert.match(first.id, /^c[0-9a-z]+$/)
})

test('结构保存在 localStorage，读取后内容一致', () => {
  const storage = createMemoryStorage()
  globalThis.localStorage = storage
  const project = createEmptyProject('保存测试')
  project.canvases[0].assets.push({ id: 1, name: '素材', width: 2, height: 2 })
  project.canvases[0].objects.push({ id: 9, name: '图层', x: 0, y: 0, z: 1 })
  assert.equal(saveProjects([project]), true)
  const { projects } = loadProjects()
  assert.equal(projects.length, 1)
  assert.equal(projects[0].name, '保存测试')
  assert.equal(projects[0].canvases[0].assets[0].name, '素材')
  assert.equal(projects[0].canvases[0].objects[0].name, '图层')
  delete globalThis.localStorage
})

test('图片键同时覆盖素材库和画布图层', () => {
  const project = createEmptyProject('键测试')
  project.canvases[0].assets.push({ id: 11, name: 'A' })
  project.canvases[0].objects.push({ id: 5, name: '图层' })
  const keys = collectImageKeys([project])
  assert.deepEqual([...keys].sort(), [imageKeyForAsset(11), imageKeyForObject(5)].sort())
})

test('图片写入数据库后标记为已存储，不再重复写入', async () => {
  const saved = []
  globalThis.__assetStoreMock = {
    save: (id, dataUrl) => { saved.push([String(id), dataUrl]); return Promise.resolve(true) },
    remove: () => Promise.resolve()
  }
  const project = createEmptyProject('图片测试')
  project.canvases[0].assets.push({ id: 1, name: '图', dataUrl: 'data:image/png;base64,AAA' })
  project.canvases[0].objects.push({ id: 7, name: '图层', dataUrl: 'data:image/png;base64,BBB' })
  await syncAssetImages([project])
  assert.equal(saved.length, 2)
  assert.deepEqual(saved.map(item => item[0]).sort(), [imageKeyForAsset(1), imageKeyForObject(7)].sort())
  assert.equal(project.canvases[0].assets[0].imageStored, true)
  assert.equal(project.canvases[0].objects[0].imageStored, true)
  await syncAssetImages([project])
  assert.equal(saved.length, 2)
  delete globalThis.__assetStoreMock
})

test('删除素材后数据库里的旧图片被清理', async () => {
  const removed = []
  globalThis.__assetStoreMock = {
    save: () => Promise.resolve(true),
    remove: id => { removed.push(String(id)); return Promise.resolve() }
  }
  const project = createEmptyProject('清理测试')
  project.canvases[0].assets.push({ id: 1, name: '旧图', dataUrl: 'data:image/png;base64,AAA' })
  await syncAssetImages([project])
  project.canvases[0].assets = []
  await syncAssetImages([project], new Set([imageKeyForAsset(1)]))
  assert.deepEqual(removed, [imageKeyForAsset(1)])
  delete globalThis.__assetStoreMock
})

test('读取后图片从数据库补回', async () => {
  globalThis.__assetStoreMock = {
    load: key => Promise.resolve(key === imageKeyForObject(7) ? 'data:image/png;base64,CCC' : ''),
    save: () => Promise.resolve(true),
    remove: () => Promise.resolve(),
    keys: () => Promise.resolve([])
  }
  const project = createEmptyProject('补图测试')
  project.canvases[0].objects.push({ id: 7, name: '图层', dataUrl: '' })
  await hydrateAssetImages([project])
  assert.equal(project.canvases[0].objects[0].dataUrl, 'data:image/png;base64,CCC')
  delete globalThis.__assetStoreMock
})

test('旧版单画布数据自动迁移成新项目', () => {
  const storage = createMemoryStorage()
  storage.setItem('pixel-assembly-vue-project', JSON.stringify({
    objects: [{ id: 1, name: '旧图层' }],
    assets: [{ id: 2, name: '旧素材' }],
    camera: { x: 10, y: 20, scale: 5 }
  }))
  globalThis.localStorage = storage
  const { projects, migrated } = loadProjects()
  assert.equal(migrated, true)
  assert.equal(projects.length, 1)
  assert.equal(projects[0].canvases.length, 1)
  assert.equal(projects[0].canvases[0].objects[0].name, '旧图层')
  assert.equal(projects[0].canvases[0].assets[0].name, '旧素材')
  assert.equal(projects[0].canvases[0].camera.scale, 5)
  delete globalThis.localStorage
})

test('读取时补全缺失字段，不丢失已有数据', () => {
  const canvas = normalizeCanvasForTest({ id: 'c1', name: '残缺画布', objects: [{ id: 1 }] })
  assert.equal(canvas.id, 'c1')
  assert.equal(canvas.name, '残缺画布')
  assert.equal(canvas.objects.length, 1)
  assert.ok(canvas.canvas.background)
  assert.ok(canvas.grid.largeEvery)
})
