import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareVisionRuntime } from '../src/tracking/vision-runtime.ts'

test('cached MediaPipe module restores the consumed factory for a second task', async () => {
  const path = import.meta.resolve('@mediapipe/tasks-vision/vision_wasm_module_internal.js')
  const original = globalThis.ModuleFactory
  const debug = globalThis.custom_dbg
  try {
    await prepareVisionRuntime(path)
    const factory = globalThis.ModuleFactory
    assert.equal(typeof factory, 'function')
    // MediaPipe clears this after creating the face runtime.
    globalThis.ModuleFactory = undefined
    await import(path)
    assert.equal(globalThis.ModuleFactory, undefined, 'cached import does not rerun the global assignment')
    await prepareVisionRuntime(path)
    assert.equal(globalThis.ModuleFactory, factory, 'hand startup receives the factory again')
  } finally {
    globalThis.ModuleFactory = original
    globalThis.custom_dbg = debug
  }
})
