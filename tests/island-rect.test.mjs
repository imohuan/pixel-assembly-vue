import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeRect,
  rectEdgeColors,
  removeRectEdgeBackground,
  splitRectComponents,
  detectContentRect,
  rectBorderBackground,
  wholeRectComponent
} from '../src/hooks/islandRect.js'

const makeData = (width, height, paint) => {
  const data = new Uint8ClampedArray(width * height * 4)
  paint((x, y, color) => {
    const index = (y * width + x) * 4
    data[index] = color[0]
    data[index + 1] = color[1]
    data[index + 2] = color[2]
    data[index + 3] = color[3] ?? 255
  })
  return data
}

const WHITE = [255, 255, 255, 255]
const RED = [255, 0, 0, 255]
const BLUE = [0, 0, 255, 255]
const CLEAR = [0, 0, 0, 0]

test('边缘被删空后，仍按边框内的白色背景抠掉', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  for (let y = 7; y < 9; y += 1) {
    for (let x = 7; x < 9; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  const removed = removeRectEdgeBackground(data, width, height, rect, 32)
  assert.ok(removed > 0, '应该抠掉白色背景')
  const alphaAt = (x, y) => data[(y * width + x) * 4 + 3]
  assert.equal(alphaAt(2, 2), 0, '边框内的白色被抠掉')
  assert.equal(alphaAt(4, 4), 255, '角色保留')
  assert.equal(alphaAt(7, 7), 255, '角色保留')
  assert.equal(alphaAt(0, 0), 0, '边框外本来就是透明')
})

test('抠完背景后，角色分成多个孤岛', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  for (let y = 7; y < 9; y += 1) {
    for (let x = 7; x < 9; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  removeRectEdgeBackground(data, width, height, rect, 32)
  const components = splitRectComponents(data, width, height, rect, 8)
  assert.equal(components.length, 2, '两个角色各成一个孤岛')
})

test('不抠背景时，白底把角色连成一片', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  const components = splitRectComponents(data, width, height, rect, 8)
  assert.equal(components.length, 1, '这就是现在的 bug：只有一个岛')
})

test('边框外的内容不参与孤岛计算', () => {
  const width = 10
  const height = 10
  const data = makeData(width, height, () => {})
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 10; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  for (let y = 5; y < 7; y += 1) {
    for (let x = 5; x < 7; x += 1) data.set(RED, (y * width + x) * 4)
  }
  const components = splitRectComponents(data, width, height, { x: 0, y: 3, w: 10, h: 7 }, 8)
  assert.equal(components.length, 1, '边框外的蓝色不算进来')
  assert.equal(components[0].area, 4)
})

test('边框四角全是透明时不抠背景', () => {
  const width = 6
  const height = 6
  const data = makeData(width, height, () => {})
  const rect = { x: 0, y: 0, w: 6, h: 6 }
  for (let y = 2; y < 4; y += 1) {
    for (let x = 2; x < 4; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  assert.deepEqual(rectEdgeColors(data, width, rect), [])
  assert.equal(removeRectEdgeBackground(data, width, height, rect, 32), 0)
  assert.equal(data[(2 * width + 2) * 4 + 3], 255, '内容没有被误删')
})

test('边框超出图片时不会越界', () => {
  assert.deepEqual(normalizeRect({ x: -3, y: -3, w: 99, h: 99 }, 10, 8), { x: 0, y: 0, w: 10, h: 8 })
  assert.equal(normalizeRect({ x: 20, y: 0, w: 4, h: 4 }, 10, 8), null)
  assert.equal(normalizeRect(null, 10, 8), null)
  const data = makeData(4, 4, () => {})
  assert.deepEqual(splitRectComponents(data, 4, 4, { x: 0, y: 0, w: 99, h: 99 }, 8), [])
})

test('选区内的背景不被抠掉', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  const mask = new Uint8Array(width * height)
  for (let y = 2; y < 4; y += 1) {
    for (let x = 2; x < 4; x += 1) mask[y * width + x] = 1
  }
  removeRectEdgeBackground(data, width, height, rect, 32, mask)
  assert.equal(data[(2 * width + 2) * 4 + 3], 255, '选区里的白色保留')
  assert.equal(data[(9 * width + 9) * 4 + 3], 0, '选区外的白色被抠掉')
})

test('透明图里自动找到不透明区域作为边框', () => {
  const width = 20
  const height = 16
  const data = makeData(width, height, () => {})
  for (let y = 4; y < 14; y += 1) {
    for (let x = 5; x < 15; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  assert.deepEqual(detectContentRect(data, width, height), { x: 5, y: 4, w: 10, h: 10 })
})

test('整张图全透明时没有边框', () => {
  const data = makeData(8, 8, () => {})
  assert.equal(detectContentRect(data, 8, 8), null)
})

test('边框主色占多数时认作可抠背景', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  assert.ok(rectBorderBackground(data, width, rect, 32), '四角都是白色，认作背景')
  data.set(RED, (2 * width + 2) * 4)
  assert.ok(rectBorderBackground(data, width, rect, 32), '只有一角是角色，主色仍是白色')
})

test('边框颜色杂乱时不认作可抠背景', () => {
  const width = 8
  const height = 8
  const data = makeData(width, height, () => {})
  const rect = { x: 0, y: 0, w: 8, h: 8 }
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 0; y < 8; y += 1) data.set(RED, (y * width + 0) * 4)
  for (let x = 1; x < 8; x += 1) data.set(BLUE, (7 * width + x) * 4)
  assert.equal(rectBorderBackground(data, width, rect, 32), null)
})

test('四角有透明时不认作可抠背景', () => {
  const width = 8
  const height = 8
  const data = makeData(width, height, () => {})
  assert.equal(rectBorderBackground(data, width, { x: 0, y: 0, w: 8, h: 8 }, 32), null)
})

test('能返回背景色时，抠背景只按这个颜色，不误删角色', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 2; y < 10; y += 1) {
    for (let x = 2; x < 10; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  const bg = rectBorderBackground(data, width, rect, 32)
  assert.ok(bg)
  const removed = removeRectEdgeBackground(data, width, height, rect, 32, null, [bg])
  assert.ok(removed > 0)
  assert.equal(data[(4 * width + 4) * 4 + 3], 255, '角色不被误删')
})

test('第三步：白底四个角是白色时，角色能分成两个部件', () => {
  const width = 20
  const height = 16
  const data = makeData(width, height, () => {})
  for (let y = 4; y < 14; y += 1) {
    for (let x = 5; x < 15; x += 1) data.set(WHITE, (y * width + x) * 4)
  }
  for (let y = 6; y < 8; y += 1) {
    for (let x = 7; x < 9; x += 1) data.set(RED, (y * width + x) * 4)
  }
  for (let y = 10; y < 12; y += 1) {
    for (let x = 11; x < 13; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  const rect = detectContentRect(data, width, height)
  assert.deepEqual(rect, { x: 5, y: 4, w: 10, h: 10 })
  assert.ok(rectBorderBackground(data, width, rect, 32))
  removeRectEdgeBackground(data, width, height, rect, 32)
  const components = splitRectComponents(data, width, height, rect, 8)
  assert.equal(components.length, 2)
})

test('第三步：已经抠干净的图不会被二次误删', () => {
  const width = 20
  const height = 16
  const data = makeData(width, height, () => {})
  for (let y = 6; y < 8; y += 1) {
    for (let x = 7; x < 9; x += 1) data.set(RED, (y * width + x) * 4)
  }
  for (let y = 10; y < 12; y += 1) {
    for (let x = 11; x < 13; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  const rect = detectContentRect(data, width, height)
  assert.equal(rectBorderBackground(data, width, rect, 32), null, '四角是透明的，不该再抠')
  const components = splitRectComponents(data, width, height, rect, 8)
  assert.equal(components.length, 2)
})

test('关闭分离孤岛时，整块算一个部件', () => {
  const width = 12
  const height = 12
  const data = makeData(width, height, () => {})
  const rect = { x: 2, y: 2, w: 8, h: 8 }
  for (let y = 4; y < 6; y += 1) {
    for (let x = 4; x < 6; x += 1) data.set(RED, (y * width + x) * 4)
  }
  for (let y = 7; y < 9; y += 1) {
    for (let x = 7; x < 9; x += 1) data.set(BLUE, (y * width + x) * 4)
  }
  const components = wholeRectComponent(data, width, rect)
  assert.equal(components.length, 1)
  assert.equal(components[0].area, 8)
})
