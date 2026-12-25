import './style.css'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main>
    <div class="eyebrow">PARALLAX / WORLD EXPLORER</div>
    <h1>A new perspective.<br><span>Powered by you.</span></h1>
    <p class="intro">Explore a 3D world with a turn of your head. Your browser handles the vision. Your webcam stays yours.</p>
    <section aria-labelledby="setup-title">
      <div class="section-label">PHASE 00</div>
      <h2 id="setup-title">Getting ready to explore</h2>
      <dl>
        <div><dt>TypeScript frontend</dt><dd class="ready">Ready</dd></div>
        <div><dt>Go backend</dt><dd id="health" role="status">Checking...</dd></div>
        <div><dt>Cesium browser token</dt><dd id="token"></dd></div>
      </dl>
      <button id="retry" type="button">Check connection again &nearr;</button>
      <p class="hint">Next: connect Cesium ion, then render terrain and buildings.</p>
    </section>
    <footer>HEAD TRACKING / GESTURE WALKING / REAL PLACES</footer>
  </main>
`
const token = document.querySelector<HTMLElement>('#token')!
const configured = Boolean(import.meta.env.VITE_CESIUM_ION_TOKEN?.trim())
token.textContent = configured ? 'Configured (not verified)' : 'Needs setup'
token.className = configured ? 'ready' : 'pending'

async function checkHealth() {
  const status = document.querySelector<HTMLElement>('#health')!
  status.textContent = 'Checking...'
  status.className = ''
  try {
    const response = await fetch('/health', { signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error('Server unavailable')
    const data = await response.json()
    if (data.status !== 'ok') throw new Error('Unexpected response')
    status.textContent = 'Connected'
    status.className = 'ready'
  } catch {
    status.textContent = 'Offline: run Go server'
    status.className = 'pending'
  }
}
document.querySelector('#retry')!.addEventListener('click', checkHealth)
void checkHealth()
