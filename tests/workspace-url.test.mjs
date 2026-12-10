import test from 'node:test'
import assert from 'node:assert/strict'
import { readQueryCanvasId, writeQueryCanvasId } from '../src/hooks/workspaceUrl.js'

const createWindow = (href = 'https://example.com/pixel-assembly-vue/') => {
  const pushed = []
  const replaced = []
  const win = {
    location: { href },
    history: {
      pushState: (state, title, url) => pushed.push({ state, url }),
      replaceState: (state, title, url) => replaced.push({ state, url })
    }
  }
  globalThis.window = win
  return { win, pushed, replaced }
}

test('读取 URL 上的画布参数', () => {
  createWindow('https://example.com/app/?canvas=c123')
  assert.equal(readQueryCanvasId(), 'c123')
})

test('没有参数时返回空字符串', () => {
  createWindow('https://example.com/app/')
  assert.equal(readQueryCanvasId(), '')
})

test('切换画布时写入历史记录', () => {
  const { pushed } = createWindow('https://example.com/app/?canvas=c1')
  writeQueryCanvasId('c2')
  assert.equal(pushed.length, 1)
  assert.equal(pushed[0].state.canvasId, 'c2')
  assert.match(pushed[0].url, /canvas=c2/)
})

test('同一个画布不重复写历史记录', () => {
  const { pushed } = createWindow('https://example.com/app/?canvas=c1')
  writeQueryCanvasId('c1')
  assert.equal(pushed.length, 0)
})

test('初始化时用替换而不是新增历史记录', () => {
  const { pushed, replaced } = createWindow('https://example.com/app/')
  writeQueryCanvasId('c1', true)
  assert.equal(pushed.length, 0)
  assert.equal(replaced.length, 1)
  assert.match(replaced[0].url, /canvas=c1/)
})

test('保留 URL 上其他参数', () => {
  const { pushed } = createWindow('https://example.com/app/?foo=1&canvas=c1')
  writeQueryCanvasId('c2')
  assert.match(pushed[0].url, /foo=1/)
  assert.match(pushed[0].url, /canvas=c2/)
})
