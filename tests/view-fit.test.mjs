import test from 'node:test'
import assert from 'node:assert/strict'
import { partsBounds, fitViewToTarget } from '../src/hooks/viewFit.js'

const parts = [
  { x: 63, y: 14, width: 20, height: 20 },
  { x: 90, y: 30, width: 10, height: 15 }
]

test('多个部件的包围盒覆盖所有部件', () => {
  assert.deepEqual(partsBounds(parts), { x: 63, y: 14, width: 37, height: 31 })
})

test('只有一个部件时就是它自己', () => {
  assert.deepEqual(partsBounds([{ x: 5, y: 6, width: 7, height: 8 }]), { x: 5, y: 6, width: 7, height: 8 })
})

test('空列表和无效部件返回 null', () => {
  assert.equal(partsBounds([]), null)
  assert.equal(partsBounds(null), null)
  assert.equal(partsBounds([{ x: 0, y: 0, width: 0, height: 4 }]), null)
  assert.equal(partsBounds([{ x: 0, y: 0 }]), null)
})

test('无效部件被跳过，不影响其他部件', () => {
  assert.deepEqual(partsBounds([
    { x: 2, y: 2, width: 4, height: 4 },
    { x: null, y: 0, width: 4, height: 4 }
  ]), { x: 2, y: 2, width: 4, height: 4 })
})

test('聚焦时把目标放在面板正中间', () => {
  const view = fitViewToTarget({ width: 800, height: 600 }, { x: 100, y: 50, width: 100, height: 100 })
  const centerX = view.x + (100 + 50) * view.scale
  const centerY = view.y + (50 + 50) * view.scale
  assert.ok(Math.abs(centerX - 400) < .01)
  assert.ok(Math.abs(centerY - 300) < .01)
})

test('缩放按留白比例计算，不会超出面板', () => {
  const view = fitViewToTarget({ width: 800, height: 600 }, { x: 0, y: 0, width: 400, height: 300 })
  assert.ok(Math.abs(view.scale - 1.72) < .01)
})

test('目标在画布中间也能正确居中', () => {
  const view = fitViewToTarget({ width: 400, height: 400 }, { x: 100, y: 100, width: 200, height: 200 }, 1)
  assert.ok(Math.abs(view.x + 200 * view.scale - 200) < .01)
  assert.ok(Math.abs(view.y + 200 * view.scale - 200) < .01)
})

test('参数不合法时返回 null', () => {
  assert.equal(fitViewToTarget(null, { width: 1, height: 1 }), null)
  assert.equal(fitViewToTarget({ width: 800, height: 600 }, null), null)
  assert.equal(fitViewToTarget({ width: 800, height: 600 }, { x: 0, y: 0, width: 0, height: 10 }), null)
})
