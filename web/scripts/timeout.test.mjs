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
