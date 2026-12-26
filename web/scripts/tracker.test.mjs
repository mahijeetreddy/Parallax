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

test('unchanged tracking status is published once instead of every animation frame', async () => {
  const { tracker, messages } = setup(() => {})
  tracker.active = true
  tracker.vision = { request() { assert.fail('vision ran while unfocused') }, close() {} }
  globalThis.document = { hasFocus: () => false }
  globalThis.requestAnimationFrame = () => 1
  try {
    for (let i = 0; i < 120; i++) await tracker.tick(i * 17)
    assert.equal(messages.length, 1)
  } finally { tracker.stop() }
})

test('a delayed vision response cannot apply an old head pose or walking command', async () => {
  const { tracker, video, messages } = setup(() => {})
  const previousBitmap = globalThis.createImageBitmap
  globalThis.createImageBitmap = async () => ({ close() {} })
  globalThis.document = { hasFocus: () => true }
  globalThis.requestAnimationFrame = () => 1
  video.readyState = 2
  video.currentTime = 1
  tracker.active = true
  tracker.lastRun = -Infinity
  tracker.vision = { request: async () => ({ pose: { yaw: 1, pitch: 0 }, gesture: 'walk' }), close() {} }
  tracker.onPose = () => assert.fail('stale pose applied')
  const gestures = []
  tracker.onGesture = gesture => gestures.push(gesture)
  try {
    await tracker.tick(performance.now() - 700)
    assert.deepEqual(gestures, ['none'])
    assert.match(messages.at(-1), /catching up/)
  } finally { tracker.stop(); globalThis.createImageBitmap = previousBitmap }
})
