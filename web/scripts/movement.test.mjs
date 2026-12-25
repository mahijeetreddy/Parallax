import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyHand, GestureGate } from '../src/tracking/gestures.ts'
import { walkingStep } from '../src/movement/motion.ts'

function hand(extended = [true, true, true, true]) {
  const p = Array.from({ length: 21 }, () => ({ x: .5, y: .8, z: 0 }))
  for (const [index, base] of [5,9,13,17].entries()) {
    const x = .43 + index * .045
    p[base] = { x, y: .6, z: 0 }
    p[base + 1] = { x, y: .5, z: 0 }
    p[base + 2] = { x, y: .43, z: 0 }
    p[base + 3] = { x, y: extended[index] ? .35 : .68, z: 0 }
  }
  return p
}
test('recognizes palm and fist and rejects incomplete hands', () => {
  assert.equal(classifyHand(hand()), 'walk')
  assert.equal(classifyHand(hand([false,false,false,false])), 'stop')
  assert.equal(classifyHand(undefined), 'none')
  assert.equal(classifyHand([]), 'none')
  assert.equal(classifyHand(hand([true,true,false,false])), 'unknown')
})
test('pointing direction accounts for mirrored camera preview', () => {
  const p = hand([true,false,false,false])
  p[8] = { x: .1, y: .6, z: 0 }
  assert.equal(classifyHand(p), 'right')
  p[8] = { x: .95, y: .6, z: 0 }
  assert.equal(classifyHand(p), 'left')
})
test('motion requires hold; fist/loss stops immediately; stale commands expire', () => {
  const gate = new GestureGate()
  gate.update('walk', 100)
  assert.equal(gate.current(100), 'none')
  gate.update('walk', 400)
  assert.equal(gate.current(400), 'walk')
  gate.update('stop', 410)
  assert.equal(gate.current(410), 'stop')
  gate.update('walk', 420)
  assert.equal(gate.current(420), 'none')
  gate.update('walk', 730)
  assert.equal(gate.current(730), 'walk')
  assert.equal(gate.current(1331), 'none')
  gate.update('none', 1340)
  assert.equal(gate.current(1340), 'none')
})
test('emergency stop requires releasing the held motion gesture', () => {
  const gate = new GestureGate()
  gate.reset(true)
  gate.update('walk', 100)
  gate.update('walk', 500)
  assert.equal(gate.current(500), 'none')
  gate.update('none', 510)
  gate.update('walk', 520)
  gate.update('walk', 830)
  assert.equal(gate.current(830), 'walk')
})
test('walking follows heading with normalized diagonals and bounded frame time', () => {
  const north = walkingStep(0, 0, 0, 1, 0, .05)
  const east = walkingStep(0, 0, Math.PI / 2, 1, 0, .05)
  assert.ok(north.latitude > 0 && north.longitude === 0)
  assert.ok(east.longitude > 0)
  assert.ok(Math.abs(north.distance - .07) < 1e-12)
  assert.ok(Math.abs(walkingStep(0, 0, 0, 1, 1, .05).distance - .07) < 1e-12)
  assert.ok(Math.abs(walkingStep(0, 0, 0, 1, 0, 5).distance - .07) < 1e-12)
  assert.equal(walkingStep(0, 0, 0, 0, 0, .05).distance, 0)
})
