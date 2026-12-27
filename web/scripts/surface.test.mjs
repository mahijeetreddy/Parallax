import test from 'node:test'
import assert from 'node:assert/strict'
import { Cartographic } from 'cesium'
import { meshSurface, terrainSurface } from '../src/movement/surface.ts'
import { sceneryMode } from '../src/config/scenery.ts'

test('standard scenery is the default; unknown provider settings fail explicitly', () => {
  assert.equal(sceneryMode(), 'standard')
  assert.equal(sceneryMode(''), 'standard')
  assert.equal(sceneryMode('photorealistic'), 'photorealistic')
  assert.throws(() => sceneryMode('google'), /VITE_SCENERY/)
})

test('mesh queries are bounded to 10 Hz and cached heights cannot cover distant moves', () => {
  let time = 0, reads = 0
  const surface = meshSurface({ scene: {
    sampleHeightSupported: true,
    sampleHeight: () => { reads++; return 20 },
  } }, () => time)
  const point = Cartographic.fromDegrees(0, 0)
  assert.equal(surface.height(point), 20)
  for (time = 1; time < 100; time++) assert.equal(surface.height(point), 20)
  assert.equal(reads, 1)
  time = 99
  assert.equal(surface.height(Cartographic.fromDegrees(.001, 0)), undefined)
  assert.equal(reads, 1)
  time = 100
  assert.equal(surface.height(point), 20)
  assert.equal(reads, 2)
  assert.equal(surface.refineLoadedHeight, false, 'mesh heights must not inherit terrain bias corrections')
})

test('mesh sampling clones input and rejects missing coverage without a terrain fallback', async () => {
  const input = Cartographic.fromDegrees(2, 48)
  const scene = { sampleHeightSupported: true, sampleHeight: () => NaN,
    sampleHeightMostDetailed: async points => { points[0].height = 42; return points },
  }
  const surface = meshSurface({ scene })
  assert.equal(surface.height(input), undefined)
  assert.equal((await surface.sample(input)).height, 42)
  assert.equal(input.height, 0)
  scene.sampleHeightMostDetailed = async points => { points[0].height = undefined; return points }
  await assert.rejects(surface.sample(input), /No photorealistic surface/)
  scene.sampleHeightSupported = false
  assert.equal(surface.height(input), undefined)
  await assert.rejects(surface.sample(input), /depth texture/)
})

test('terrain surface retains the existing loaded-height correction behavior', () => {
  const surface = terrainSurface({ scene: { globe: { getHeight: () => 12 } } })
  assert.equal(surface.height(Cartographic.fromDegrees(0, 0)), 12)
  assert.equal(surface.refineLoadedHeight, true)
})
