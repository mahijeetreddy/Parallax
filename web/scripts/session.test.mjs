import test from 'node:test'
import assert from 'node:assert/strict'
import { SessionHub } from '../src/session.ts'

class Element {
  textContent = ''
  value = 'Explorer'
  children = []
  listeners = new Map()
  addEventListener(name, callback) { this.listeners.set(name, callback) }
  replaceChildren(...children) { this.children = children }
  append(child) { this.children.push(child) }
  querySelectorAll() { return this.children }
  showModal() { this.open = true }
  close() { this.open = false }
  remove() {}
}
const json = (value, status = 200) => ({ ok: status < 400, status, json: async () => value })
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done }); return { promise, resolve } }
const flush = () => new Promise(resolve => setImmediate(resolve))

async function setup(t) {
  const elements = new Map()
  const el = selector => { if (!elements.has(selector)) elements.set(selector, new Element()); return elements.get(selector) }
  const sockets = []
  const lands = []
  globalThis.document = { body: { insertAdjacentHTML() {} }, querySelector: el, createElement: () => new Element() }
  globalThis.localStorage = { getItem: () => 'test-token', setItem() {} }
  globalThis.location = { protocol: 'http:', host: 'localhost' }
  globalThis.WebSocket = class {
    static OPEN = 1
    readyState = 1
    constructor() { sockets.push(this) }
    send() {}
    close() { this.readyState = 3 }
  }
  globalThis.fetch = async path => json(path === '/api/session' ? { ok: true } : [])
  const hub = new SessionHub({ canExplore: () => true, position: () => null, land: p => lands.push(p), guessMode() {}, pause() {}, challengeChanged() {} })
  await flush()
  t.after(() => hub.dispose())
  return { hub, el, sockets, lands }
}

test('a late score cannot replace the state after exiting a challenge', async t => {
  const { hub, el } = await setup(t)
  hub.challenge = { id: 'old', lon: 0, lat: 0, heading: 0 }
  hub.guessing = true
  const response = deferred()
  globalThis.fetch = async path => path.endsWith('/guess') ? response.promise : json([])
  const submitting = hub.submitGuess(0, 0)
  hub.exitChallenge()
  const message = el('#challenge-result').textContent
  response.resolve(json({ score: 5000, distanceKm: 0, place: 'Old place' }))
  await submitting
  assert.equal(el('#challenge-result').textContent, message)
  assert.equal(hub.activeChallenge, false)
})

test('expired or already-scored challenges unlock a new round', async t => {
  const { hub, el } = await setup(t)
  for (const status of [404, 409, 410]) {
    hub.challenge = { id: 'expired', lon: 0, lat: 0, heading: 0 }
    hub.guessing = true
    globalThis.fetch = async path => path.endsWith('/guess') ? json({ error: 'Round unavailable' }, status) : json([])
    await hub.submitGuess(0, 0)
    assert.equal(hub.activeChallenge, false)
    assert.equal(hub.pickingGuess, false)
    assert.equal(el('#new-challenge').disabled, false)
    assert.equal(el('#challenge-result').textContent, 'Round unavailable')
  }
})

test('leaderboard refresh failure does not hide a successfully saved score', async t => {
  const { hub, el } = await setup(t)
  hub.challenge = { id: 'round', lon: 0, lat: 0, heading: 0 }
  hub.guessing = true
  globalThis.fetch = async path => path.endsWith('/guess') ? json({ score: 5000, distanceKm: 0, place: 'Paris' }) : json({ error: 'Unavailable' }, 503)
  await hub.submitGuess(0, 0)
  assert.match(el('#challenge-result').textContent, /Paris.*5000/)
  assert.match(el('#backend-status').textContent, /score was saved/)
})

test('reconnect ignores callbacks from a superseded WebSocket', async t => {
  const { hub, sockets, el } = await setup(t)
  const old = sockets[0]
  const oldMessage = old.onmessage
  const oldClose = old.onclose
  hub.connectSocket()
  sockets[1].onmessage({ data: JSON.stringify({ type: 'ready' }) })
  oldMessage({ data: JSON.stringify({ type: 'error', error: 'stale error' }) })
  oldClose({ code: 1008 })
  assert.equal(hub.socketReady, true)
  assert.match(el('#backend-status').textContent, /Connected/)
  assert.equal(old.onopen, null)
  assert.equal(old.onmessage, null)
})

test('a slower refresh cannot overwrite newer visit data', async t => {
  const { hub, el } = await setup(t)
  const old = deferred()
  let calls = 0
  globalThis.fetch = async path => path.endsWith('/visits') ? ++calls === 1 ? old.promise : json([{ name: 'New', distance: 2, seconds: 3 }]) : json([])
  const first = hub.refresh()
  await hub.refresh()
  old.resolve(json([{ name: 'Old', distance: 0, seconds: 0 }]))
  await first
  assert.match(el('#visit-list').children[0].textContent, /^New/)
})

test('disposing during challenge creation cannot teleport or update the page', async t => {
  const { hub, lands } = await setup(t)
  const response = deferred()
  globalThis.fetch = async () => response.promise
  const starting = hub.startChallenge()
  hub.dispose()
  response.resolve(json({ id: 'late', lon: 1, lat: 2, heading: 0 }))
  await starting
  assert.deepEqual(lands, [])
  assert.equal(hub.activeChallenge, false)
})

test('manual reconnect reuses a healthy socket instead of creating a duplicate session connection', async t => {
  const { hub, sockets } = await setup(t)
  sockets[0].onmessage({ data: JSON.stringify({ type: 'ready' }) })
  await hub.connect()
  assert.equal(sockets.length, 1)
  assert.equal(hub.socketReady, true)
})

test('failed journal refresh does not mark a valid session offline', async t => {
  const { hub, el } = await setup(t)
  globalThis.fetch = async path => path === '/api/session' ? json({ ok: true }) : json({ error: 'Temporary failure' }, 503)
  await hub.connect()
  assert.equal(hub.connected, true)
  assert.equal(el('#new-challenge').disabled, false)
  assert.match(el('#backend-status').textContent, /saved data could not refresh/)
})
