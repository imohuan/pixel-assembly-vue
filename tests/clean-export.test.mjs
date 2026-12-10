import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import {
  MAX_SIDE,
  clampSide,
  scaleSize,
  fitSize,
  findContentBounds,
  cropToContent,
  renderExport
} from '../src/hooks/cleanExport.js'

const makeSource = (width, height, paint) => {
  const canvas = createCanvas(width, height)
  const context = canvas.getContext('2d')
  context.imageSmoothingEnabled = false
  paint?.(context)
  return canvas
}

const pixelAt = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data)

test('擦除右侧内容后，内容边界只包含剩余像素', () => {
  const source = makeSource(4, 4, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 2, 4)
  })
  const data = source.getContext('2d').getImageData(0, 0, 4, 4).data
  assert.deepEqual(findContentBounds(data, 4, 4), { x: 0, y: 0, w: 2, h: 4 })
})

test('裁剪后尺寸等于当前内容尺寸，像素不变形', () => {
  const source = makeSource(4, 4, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 2, 4)
  })
  const cropped = cropToContent(source, { createCanvas })
  assert.equal(cropped.width, 2)
  assert.equal(cropped.height, 4)
  assert.deepEqual(pixelAt(cropped, 0, 0), [255, 0, 0, 255])
})

test('按边框边界裁剪时，只取边框范围内的像素', () => {
  const source = makeSource(4, 4, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 2, 4)
    context.fillStyle = '#0000ff'
    context.fillRect(3, 0, 1, 4)
  })
  const cropped = cropToContent(source, { bounds: { x: 0, y: 0, w: 2, h: 4 }, createCanvas })
  assert.equal(cropped.width, 2)
  assert.equal(cropped.height, 4)
  assert.deepEqual(pixelAt(cropped, 0, 0), [255, 0, 0, 255])
  assert.deepEqual(pixelAt(cropped, 1, 3), [255, 0, 0, 255])
})

test('边框边界超出图片范围时不会越界', () => {
  const source = makeSource(2, 2, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 2, 2)
  })
  const cropped = cropToContent(source, { bounds: { x: -3, y: -3, w: 99, h: 99 }, createCanvas })
  assert.equal(cropped.width, 99)
  assert.equal(cropped.height, 99)
})
test('倍数放大基于当前内容尺寸', () => {
  assert.deepEqual(scaleSize(60, 120, 2), { width: 120, height: 240, valid: true })
  assert.deepEqual(scaleSize(169, 124, 2), { width: 338, height: 248, valid: true })
  assert.equal(scaleSize(3000, 100, 2).valid, false)
  assert.equal(clampSide(99999), MAX_SIDE)
})

test('指定尺寸按当前内容比例适配，不使用原图比例', () => {
  assert.deepEqual(fitSize(60, 120, 240, 'width'), { width: 240, height: 480 })
  assert.deepEqual(fitSize(60, 120, 240, 'height'), { width: 120, height: 240 })
  assert.deepEqual(fitSize(169, 124, 248, 'width'), { width: 248, height: 182 })
})

test('导出为透明背景时透明区保持透明', () => {
  const source = makeSource(2, 1, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 1, 1)
  })
  const output = renderExport(source, { width: 4, height: 2, background: null }, createCanvas)
  assert.equal(output.width, 4)
  assert.equal(output.height, 2)
  assert.deepEqual(pixelAt(output, 0, 0), [255, 0, 0, 255])
  assert.deepEqual(pixelAt(output, 3, 1), [0, 0, 0, 0])
})

test('导出指定背景色时透明区填充为该颜色', () => {
  const source = makeSource(2, 1, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 1, 1)
  })
  const output = renderExport(source, { width: 4, height: 2, background: '#3366ff' }, createCanvas)
  assert.deepEqual(pixelAt(output, 3, 1), [51, 102, 255, 255])
  assert.deepEqual(pixelAt(output, 0, 0), [255, 0, 0, 255])
})

test('最近邻放大保持像素块，不压缩不拉伸', () => {
  const source = makeSource(2, 1, context => {
    context.fillStyle = '#ff0000'
    context.fillRect(0, 0, 1, 1)
    context.fillStyle = '#0000ff'
    context.fillRect(1, 0, 1, 1)
  })
  const output = renderExport(source, { width: 4, height: 2, background: null }, createCanvas)
  assert.deepEqual(pixelAt(output, 0, 0), [255, 0, 0, 255])
  assert.deepEqual(pixelAt(output, 1, 1), [255, 0, 0, 255])
  assert.deepEqual(pixelAt(output, 2, 0), [0, 0, 255, 255])
  assert.deepEqual(pixelAt(output, 3, 1), [0, 0, 255, 255])
})

test('默认画布工厂按传入尺寸创建，不使用浏览器默认 300x150', async () => {
  const { defaultCreateCanvas } = await import('../src/hooks/cleanExport.js')
  const previousDocument = globalThis.document
  globalThis.document = {
    createElement: () => ({ width: 300, height: 150, getContext: () => null })
  }
  try {
    const canvas = defaultCreateCanvas(114, 219)
    assert.equal(canvas.width, 114)
    assert.equal(canvas.height, 219)
  } finally {
    globalThis.document = previousDocument
  }
})
