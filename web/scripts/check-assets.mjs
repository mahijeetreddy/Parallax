import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Compare real asset bytes, not just HTTP 200 (Vite's SPA fallback also returns 200).
const origin = process.argv[2]
const assets = [
  'Assets/Textures/NaturalEarthII/0/0/0.jpg',
  'Assets/Textures/NaturalEarthII/tilemapresource.xml',
  'Assets/Textures/SkyBox/tycho2t3_80_px.jpg',
  'Assets/Textures/moonSmall.jpg',
  'Workers/createBoxGeometry.js',
]
for (const asset of assets) {
  const expected = await readFile(`node_modules/cesium/Build/Cesium/${asset}`)
  let actual
  if (origin) {
    const response = await fetch(`${origin}/cesium/${asset}`)
    assert.equal(response.status, 200, asset)
    assert.ok(!response.headers.get('content-type')?.includes('text/html'), `${asset} returned HTML`)
    actual = Buffer.from(await response.arrayBuffer())
  } else {
    actual = await readFile(`dist/cesium/${asset}`)
  }
  assert.deepEqual(actual, expected, `${asset} differs from the original`)
  console.log(`PASS ${asset}`)
}

// Verify the ES module loaders used by the background vision worker too.
for (const [asset, source] of [
  ['vision/wasm/vision_wasm_module_internal.js', 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js'],
  ['vision/wasm/vision_wasm_module_internal.wasm', 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm'],
  ['models/face_landmarker.task', 'public/models/face_landmarker.task'],
  ['models/hand_landmarker.task', 'public/models/hand_landmarker.task'],
]) {
  const expected = await readFile(source)
  let actual
  if (origin) {
    const response = await fetch(`${origin}/${asset}`)
    assert.equal(response.status, 200, asset)
    assert.ok(!response.headers.get('content-type')?.includes('text/html'), `${asset} returned HTML`)
    actual = Buffer.from(await response.arrayBuffer())
  } else actual = await readFile(`dist/${asset}`)
  assert.deepEqual(actual, expected, `${asset} differs from the original`)
  console.log(`PASS ${asset}`)
}
