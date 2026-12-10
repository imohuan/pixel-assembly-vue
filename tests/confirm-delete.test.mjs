import test from 'node:test'
import assert from 'node:assert/strict'
import { confirmDelete, isForceDelete, registerConfirmGate, clearConfirmGate } from '../src/hooks/confirmDelete.js'

test('普通点击不算强制删除', () => {
  assert.equal(isForceDelete({}), false)
  assert.equal(isForceDelete(null), false)
  assert.equal(isForceDelete({ ctrlKey: false }), false)
})

test('按住 Ctrl 或 Command 算强制删除', () => {
  assert.equal(isForceDelete({ ctrlKey: true }), true)
  assert.equal(isForceDelete({ metaKey: true }), true)
})

test('普通点击会打开确认门，用户取消则不删除', async () => {
  const asked = []
  registerConfirmGate(message => {
    asked.push(message)
    return Promise.resolve(false)
  })
  assert.equal(await confirmDelete({}, '确认删除？'), false)
  assert.deepEqual(asked, ['确认删除？'])
  clearConfirmGate()
})

test('普通点击时用户确认则允许删除', async () => {
  registerConfirmGate(() => Promise.resolve(true))
  assert.equal(await confirmDelete({}, '确认删除？'), true)
  clearConfirmGate()
})

test('按住 Ctrl 时不打开确认门，直接允许删除', async () => {
  let called = false
  registerConfirmGate(() => {
    called = true
    return Promise.resolve(false)
  })
  assert.equal(await confirmDelete({ ctrlKey: true }, '确认删除？'), true)
  assert.equal(called, false)
  clearConfirmGate()
})

test('没有确认门时默认不删除，避免误删', async () => {
  assert.equal(await confirmDelete({}, '确认删除？'), false)
})
