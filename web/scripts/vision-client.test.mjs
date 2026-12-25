import test from 'node:test'
import assert from 'node:assert/strict'
import { VisionClient } from '../src/tracking/vision-client.ts'

function worker() {
  return { onmessage: null, onerror: null, sent: [], terminated: 0,
    postMessage(message) { this.sent.push(message) },
    terminate() { this.terminated++ },
    reply(message) { this.onmessage({ data: message }) },
  }
}
test('terminates an unresponsive model worker and clears the loading request', async () => {
  const port = worker()
  const client = new VisionClient(port, () => {})
  await assert.rejects(client.request('init', 10), /startup timed out/)
  assert.equal(port.terminated, 1)
  await assert.rejects(client.request('init', 10), /Tracking stopped/)
})
test('reports loading stages and resolves ready and frame results', async () => {
  const port = worker()
  const stages = []
  const client = new VisionClient(port, (text) => stages.push(text))
  const init = client.request('init', 100)
  port.reply({ type: 'progress', message: 'Starting runtime' })
  port.reply({ type: 'ready', id: port.sent[0].id })
  assert.equal(await init, null)
  assert.deepEqual(stages, ['Starting runtime'])
  const frame = client.request('frame', 100)
  port.reply({ type: 'pose', id: port.sent[1].id, pose: { yaw: .1, pitch: .2 } })
  assert.deepEqual(await frame, { pose: { yaw: .1, pitch: .2 }, gesture: 'none' })
  client.close()
})
test('Stop and worker errors release pending requests', async () => {
  const port = worker()
  const client = new VisionClient(port, () => {})
  const init = client.request('init', 100)
  client.close()
  await assert.rejects(init, /Tracking stopped/)
  const secondPort = worker()
  const second = new VisionClient(secondPort, () => {})
  const secondInit = second.request('init', 100)
  secondPort.onerror({})
  await assert.rejects(secondInit, /worker failed/)
  assert.equal(secondPort.terminated, 1)
})
