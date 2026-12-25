import assert from 'node:assert/strict'

// Run against the local dev servers. Creates one isolated anonymous test session.
const base = 'http://localhost:5173'
const health = await fetch(`${base}/health`).then(r => r.json())
assert.equal(health.status, 'ok')
const places = await fetch(`${base}/api/places`).then(r => r.json())
assert.ok(places.length >= 3)
const { token } = await fetch(`${base}/api/sessions`, { method: 'POST' }).then(r => r.json())
assert.ok(token)
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
const visit = await fetch(`${base}/api/visits`, { method: 'POST', headers, body: JSON.stringify({ name: 'Connection check', lon: 0, lat: 0 }) }).then(r => r.json())
assert.ok(visit.id)
await new Promise((resolve, reject) => {
 const ws = new WebSocket('ws://localhost:5173/ws')
 const timer = setTimeout(() => { ws.close(); reject(new Error('WebSocket timeout')) }, 5000)
 ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }))
 ws.onmessage = ({ data }) => { if (JSON.parse(data).type === 'ready') { clearTimeout(timer); ws.close(); resolve() } }
 ws.onerror = () => { clearTimeout(timer); reject(new Error('WebSocket connection failed')) }
})
const finish = await fetch(`${base}/api/visits/${visit.id}/finish`, { method: 'POST', headers })
assert.equal(finish.status, 200)
const saved = await fetch(`${base}/api/visits`, { headers }).then(r => r.json())
assert.equal(saved[0].finished, true)
console.log('PASS frontend proxy: health, featured places, session, WebSocket authentication, saved visit')
