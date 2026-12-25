import test from 'node:test'
import assert from 'node:assert/strict'
import { withTimeout } from '../src/timeout.ts'

test('returns successful terrain results', async () => {
  assert.deepEqual(await withTimeout(Promise.resolve([{ height: 42 }]), 100), [{ height: 42 }])
})
test('preserves request failures', async () => {
  await assert.rejects(withTimeout(Promise.reject(new Error('Unavailable')), 100), /Unavailable/)
})
test('releases a permanently pending request', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 10), /timed out/)
})

test('late world resources are released after the deadline', async () => {
  let resolve
  const disposed = []
  const resource = { tileset: 'late tileset' }
  const loading = new Promise(done => { resolve = done })
  await assert.rejects(withTimeout(loading, 5, value => disposed.push(value)), /timed out/)
  resolve(resource)
  await loading
  await Promise.resolve()
  assert.deepEqual(disposed, [resource])
})

test('successful resources stay alive', async () => {
  let disposed = false
  assert.equal(await withTimeout(Promise.resolve('ready'), 50, () => { disposed = true }), 'ready')
  assert.equal(disposed, false)
})
