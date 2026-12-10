import test from 'node:test'
import assert from 'node:assert/strict'
import { ImageData } from '@napi-rs/canvas'
import { padToFullFrame, readFrameInfo, previewCanvasSize } from '../src/hooks/fullFrame.js'

globalThis.ImageData = ImageData
const frame = {
  fullWidth: 1044,
  fullHeight: 572,
  bounds: { x: 252, y: 56, width: 240, height: 200 }
}

test('算法结果补回原图画幅，比例和原图一致', () => {
  const output = padToFullFrame(new ImageData(60, 50), frame)
  assert.equal(output.width, 261)
  assert.equal(output.height, 143)
  assert.ok(Math.abs(output.width / output.height - 1044 / 572) < .01)
})

test('内容落在原图对应位置，四周保持透明', () => {
  const imageData = new ImageData(60, 50)
  imageData.data.fill(255)
  const output = padToFullFrame(imageData, frame)
  const alphaAt = (x, y) => output.data[(y * output.width + x) * 4 + 3]
  assert.equal(alphaAt(63, 14), 255)
  assert.equal(alphaAt(122, 63), 255)
  assert.equal(alphaAt(62, 14), 0)
  assert.equal(alphaAt(123, 14), 0)
  assert.equal(alphaAt(0, 0), 0)
})

test('内容像素补回后不被改动', () => {
  const imageData = new ImageData(2, 2)
  imageData.data.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0])
  const output = padToFullFrame(imageData, {
    fullWidth: 8,
    fullHeight: 8,
    bounds: { x: 4, y: 4, width: 4, height: 4 }
  })
  const pixelAt = (x, y) => Array.from(output.data.slice((y * output.width + x) * 4, (y * output.width + x) * 4 + 4))
  assert.deepEqual(pixelAt(2, 2), [255, 0, 0, 255])
  assert.deepEqual(pixelAt(3, 3), [9, 9, 9, 0])
  assert.deepEqual(pixelAt(1, 2), [0, 0, 0, 0])
})

test('边框信息不完整时原样返回', () => {
  const imageData = new ImageData(2, 2)
  assert.equal(padToFullFrame(imageData, null), imageData)
  assert.equal(padToFullFrame(imageData, { fullWidth: 8, fullHeight: 8 }), imageData)
  assert.equal(readFrameInfo({ fullWidth: 8 }), null)
  assert.equal(readFrameInfo({ fullWidth: 8, fullHeight: 8, bounds: { x: 0, y: 0, width: 99, height: 4 } }), null)
})

test('预览图尺寸等于原图尺寸，左右才能对齐', () => {
  const output = padToFullFrame(new ImageData(60, 50), frame)
  const preview = previewCanvasSize(output, frame)
  assert.deepEqual(preview, { width: 1044, height: 572 })
})

test('预览缩放比例与原图一致，不变形', () => {
  const imageData = new ImageData(60, 50)
  const preview = previewCanvasSize(imageData, frame)
  assert.ok(Math.abs(preview.width / preview.height - 1044 / 572) < .01)
})

test('像素图比原图还大时，预览不放大', () => {
  const preview = previewCanvasSize(new ImageData(1200, 800), frame)
  assert.ok(preview.width <= 1044)
  assert.ok(preview.height <= 572)
})

