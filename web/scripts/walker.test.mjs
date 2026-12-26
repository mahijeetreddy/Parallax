import test from 'node:test'
import assert from 'node:assert/strict'
import { Cartographic } from 'cesium'
import { Walker } from '../src/movement/walker.ts'

globalThis.HTMLElement = class {}
function setup(ground = 10) {
  const listeners = new Map()
  globalThis.window = { addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) }
  globalThis.document = { addEventListener() {}, removeEventListener() {} }
  let nextFrame
  globalThis.requestAnimationFrame = fn => { nextFrame = fn; return 1 }
  globalThis.cancelAnimationFrame = () => { nextFrame = null }
  let moved = 0
  const camera = { positionCartographic: new Cartographic(0, 0, 12), heading: 0, pitch: 0,
    setView(options) { if (options.destination) { this.positionCartographic = Cartographic.fromCartesian(options.destination); moved++ } if (options.orientation) this.heading = options.orientation.heading },
  }
  const world = { camera, scene: { globe: { getHeight: () => ground }, requestRender() {} }, terrainProvider: {} }
  const walker = new Walker(world, () => {}, () => {})
  const key = (code, repeat = false) => listeners.get('keydown')({ code, repeat, target: null, preventDefault() {} })
  return { walker, world, camera, key, listeners, frame: (now = performance.now() + 30) => nextFrame?.(now), moved: () => moved }
}
test('W moves along heading and stays at eye height; Space stays stopped under key repeat', () => {
  const s = setup()
  s.walker.setEnabled(true)
  s.key('KeyW')
  s.frame()
  assert.ok(s.camera.positionCartographic.latitude > 0)
  assert.ok(Math.abs(s.camera.positionCartographic.height - 12) < .001)
  const moved = s.moved()
  s.key('Space')
  s.key('KeyW', true)
  s.frame()
  assert.equal(s.moved(), moved)
  s.walker.destroy()
})
test('missing terrain prevents walking and disabled controls do not move', () => {
  const s = setup(undefined)
  // Explicitly unavailable; default parameter otherwise supplies height 10.
  s.walker.setEnabled(true)
  s.walker.setEnabled(false)
  s.key('KeyW')
  s.frame()
  assert.equal(s.moved(), 0)
  s.walker.destroy()
  const unavailable = setup(NaN)
  unavailable.walker.setEnabled(true)
  unavailable.key('KeyW')
  unavailable.frame()
  assert.equal(unavailable.moved(), 0)
  unavailable.walker.destroy()
})
test('window blur clears keyboard movement', () => {
  const s = setup()
  s.walker.setEnabled(true)
  s.key('KeyW')
  s.listeners.get('blur')()
  s.frame()
  assert.equal(s.moved(), 0)
  s.walker.destroy()
})

test('movement keys inside the help or journal dialog do not move the world', () => {
  const s = setup()
  s.walker.setEnabled(true)
  const target = new HTMLElement()
  target.closest = selector => selector.split(',').includes('dialog') ? {} : null
  for (const code of ['KeyW', 'ArrowLeft', 'Space']) {
    s.listeners.get('keydown')({ code, target, preventDefault() { assert.fail('dialog keys must keep their native behavior') } })
  }
  s.frame()
  assert.equal(s.moved(), 0)
  assert.equal(s.camera.heading, 0)
  s.walker.destroy()
})

test('focused controls keep Space and arrow keys for native keyboard interaction', () => {
  const s = setup()
  s.walker.setEnabled(true)
  for (const element of ['button', 'summary', 'a[href]', 'input']) {
    const target = new HTMLElement()
    target.closest = selector => selector.split(',').includes(element) ? {} : null
    for (const code of ['KeyW', 'ArrowLeft', 'Space']) {
      s.listeners.get('keydown')({ code, target, preventDefault() { assert.fail(`${element} lost its keyboard action`) } })
    }
  }
  s.frame()
  assert.equal(s.moved(), 0)
  assert.equal(s.camera.heading, 0)
  s.walker.destroy()
})

test('standing still reuses landing height; walking starts detailed terrain requests', async () => {
  const s = setup()
  let requests = 0
  Object.defineProperty(s.world.terrainProvider, 'availability', { get() { requests++; return undefined } })
  s.walker.setEnabled(true)
  const began = performance.now() + 2000
  for (let i = 0; i < 50; i++) s.frame(began + i * 50)
  assert.equal(requests, 0, 'stationary viewer must not repeatedly query terrain')
  s.key('KeyW')
  for (let i = 50; i < 75; i++) { s.frame(began + i * 50); await Promise.resolve() }
  assert.ok(requests > 0, 'moving into new ground still refines its height')
  s.walker.destroy()
})

test('600 idle frames do no terrain work and do not repeatedly publish the same status', () => {
  const s = setup()
  let heightReads = 0
  let reports = 0
  s.world.scene.globe.getHeight = () => { heightReads++; return 10 }
  s.walker.report = () => reports++
  s.walker.setEnabled(true)
  const began = performance.now() + 2000
  for (let i = 0; i < 600; i++) s.frame(began + i * 17)
  assert.equal(heightReads, 0)
  assert.equal(reports, 1)
  s.key('KeyW')
  s.frame(began + 600 * 17)
  assert.ok(heightReads > 0, 'terrain safety checks resume immediately when moving')
  assert.ok(s.moved() > 0)
  s.walker.destroy()
})
