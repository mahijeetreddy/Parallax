import test from 'node:test'
import assert from 'node:assert/strict'
import { PoseFilter, poseFromMatrix, deadZone, angleDelta } from '../src/tracking/pose.ts'

function matrix(yaw, pitch) {
  // Third column of R_y(yaw) * R_x(-pitch), in column-major order.
  return { rows: 4, columns: 4, data: [1,0,0,0, 0,1,0,0, Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch),0, 0,0,0,1] }
}
function calibrate(filter) {
  let result
  for (let now = 100; now <= 2100; now += 50) result = filter.update({ yaw: 0, pitch: 0 }, now)
  assert.equal(result.calibratedNow, true)
}
test('extracts yaw/pitch and ignores translation and scale', () => {
  const m = matrix(.3, -.2)
  m.data[12] = 200
  for (const i of [8,9,10]) m.data[i] *= 4
  const pose = poseFromMatrix(m)
  assert.ok(Math.abs(pose.yaw - .3) < 1e-10)
  assert.ok(Math.abs(pose.pitch + .2) < 1e-10)
  assert.equal(poseFromMatrix(undefined), null)
  m.data[8] = NaN
  assert.equal(poseFromMatrix(m), null)
})
test('dead zone is continuous and angle wrapping uses shortest path', () => {
  assert.equal(deadZone(.02, .03), 0)
  assert.ok(Math.abs(deadZone(-.05, .03) + .02) < 1e-10)
  assert.ok(Math.abs(angleDelta(-Math.PI + .01, Math.PI - .01) - .02) < 1e-10)
})
test('requires two continuous seconds and resets after face loss', () => {
  const filter = new PoseFilter()
  for (let now = 100; now < 2000; now += 50) assert.equal(filter.update({ yaw: 0, pitch: 0 }, now).offset, null)
  filter.update(null, 2000)
  assert.equal(filter.update({ yaw: 0, pitch: 0 }, 2100).progress, 0)
  assert.equal(filter.update({ yaw: 0, pitch: 0 }, 4200).progress, 0, 'long frame gaps cannot complete calibration')
})
test('movement restarts calibration', () => {
  const filter = new PoseFilter()
  filter.update({ yaw: 0, pitch: 0 }, 100)
  assert.equal(filter.update({ yaw: .2, pitch: 0 }, 150).progress, 0)
})
test('calibration completes on a slower device without permanent resets', () => {
  const filter = new PoseFilter()
  let result
  for (let now = 100; now <= 2200; now += 300) result = filter.update({ yaw: 0, pitch: 0 }, now)
  assert.equal(result.calibratedNow, true)
  assert.equal(result.progress, 1)
})
test('smooths motion, freezes when missing and supports recalibration', () => {
  const filter = new PoseFilter()
  calibrate(filter)
  assert.equal(filter.update({ yaw: .01, pitch: .01 }, 2150).offset.yaw, 0)
  const offset = filter.update({ yaw: -.3, pitch: .2 }, 2200).offset
  assert.ok(offset.yaw > 0 && offset.yaw < .6)
  assert.ok(offset.pitch > 0 && offset.pitch < .4)
  assert.equal(filter.update(null, 2250).offset, null)
  filter.calibrate()
  assert.equal(filter.update({ yaw: 0, pitch: 0 }, 2300).offset, null)
})
