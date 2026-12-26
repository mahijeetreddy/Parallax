import test from 'node:test'
import assert from 'node:assert/strict'
import { renderScale, VisionPacer } from '../src/performance.ts'

test('balanced rendering keeps small screens sharp and reduces large-screen pixel cost', () => {
  assert.equal(renderScale(1280, 720), 1)
  assert.equal(renderScale(1920, 1080), 1)
  const scale = renderScale(3840, 2160)
  assert.equal(scale, .65)
  assert.ok(scale * scale < .43, '4K buffer uses under 43% of its original pixels')
  assert.equal(renderScale(3840, 2160, true), 1, 'full detail remains available')
  assert.equal(renderScale(0, 0), 1)
})

test('vision pacing reserves CPU headroom and recovers after expensive inference', () => {
  const pacer = new VisionPacer()
  pacer.observe(10)
  assert.equal(pacer.interval, 50)
  for (let i = 0; i < 20; i++) pacer.observe(120)
  assert.ok(pacer.interval > 180, '120 ms work must not immediately start another inference')
  for (let i = 0; i < 30; i++) pacer.observe(10)
  assert.equal(pacer.interval, 50)
  pacer.observe(3000)
  assert.ok(pacer.interval <= 1000)
  pacer.reset()
  assert.equal(pacer.interval, 50)
})
