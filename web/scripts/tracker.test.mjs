import test from 'node:test'
import assert from 'node:assert/strict'
import { HeadTracker } from '../src/tracking/head-tracker.ts'

globalThis.cancelAnimationFrame = () => {}
function setup(getUserMedia) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia } } })
  const video = { pause() {}, srcObject: null }
  const messages = []
  return { tracker: new HeadTracker(video, (message) => messages.push(message), () => {}), messages, video }
}
test('permission denial restores inactive state with actionable message', async () => {
  const { tracker, messages, video } = setup(async (constraints) => {
    assert.equal(constraints.audio, false)
    throw new DOMException('Denied', 'NotAllowedError')
  })
  await tracker.start()
  assert.equal(tracker.active, false)
  assert.equal(video.srcObject, null)
  assert.match(messages.at(-1), /permission denied/)
})
test('Stop releases a stream granted after the user cancelled', async () => {
  let resolve
  let stopped = 0
  const { tracker, video } = setup(() => new Promise((done) => { resolve = done }))
  const starting = tracker.start()
  assert.equal(tracker.active, true)
  tracker.stop()
  resolve({ getTracks: () => [{ stop: () => stopped++ }] })
  await starting
  assert.equal(stopped, 1)
  assert.equal(tracker.active, false)
  assert.equal(video.srcObject, null)
})

test('an unfocused window cannot run vision or resume gesture walking', async () => {
  const { tracker, messages } = setup(() => {})
  const gestures = []
  tracker.onGesture = gesture => gestures.push(gesture)
  tracker.active = true
  tracker.vision = { request() { assert.fail('vision ran while unfocused') }, close() {} }
  globalThis.document = { hasFocus: () => false }
  globalThis.requestAnimationFrame = () => 1
  try {
    await tracker.tick(100)
    assert.deepEqual(gestures, ['none'])
    assert.match(messages.at(-1), /paused/)
  } finally { tracker.stop() }
})
