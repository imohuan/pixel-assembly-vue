import test from 'node:test'
import assert from 'node:assert/strict'
import { pickSplitSource } from '../src/hooks/splitSource.js'

const pixel = 'data:image/png;base64,pixel'
const edited = 'data:image/png;base64,edited'

test('第二步编辑后，第三步用编辑后的图', () => {
  assert.equal(pickSplitSource(edited, pixel), edited)
})

test('第二步没编辑时，退回像素化结果', () => {
  assert.equal(pickSplitSource('', pixel), pixel)
})

test('两者都没有时返回空', () => {
  assert.equal(pickSplitSource('', ''), '')
})

test('空字符串和空白视为没有编辑', () => {
  assert.equal(pickSplitSource('   ', pixel), pixel)
})

test('非字符串输入不会返回 NaN 之类的脏值', () => {
  assert.equal(pickSplitSource(null, pixel), pixel)
  assert.equal(pickSplitSource(undefined, pixel), pixel)
  assert.equal(pickSplitSource(pixel, null), pixel)
})
