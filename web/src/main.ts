import 'cesium/Build/Cesium/Widgets/widgets.css'
import './style.css'
import { Cartesian2, Cartesian3, Cartographic, Color, ImageryLayer, Math as CesiumMath, ScreenSpaceEventHandler, ScreenSpaceEventType, Viewer, sampleTerrainMostDetailed } from 'cesium'
import { createOverviewImagery, createGroundImagery, createWorldSource } from './config/tiles'
import { withTimeout } from './timeout'
import { HeadTracker } from './tracking/head-tracker'
import { Walker } from './movement/walker'
import { SessionHub } from './session'

let places = [
  { name: 'San Francisco', detail: 'Embarcadero waterfront', lon: -122.3933, lat: 37.7955, heading: 315 },
  { name: 'Paris', detail: 'Champ de Mars', lon: 2.2985, lat: 48.8556, heading: 325 },
  { name: 'Grand Canyon', detail: 'Mather Point', lon: -112.1078, lat: 36.0617, heading: 0 },
]

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div id="world" aria-label="Interactive 3D globe"></div>
  <header><a class="brand" href="/">P<span> / </span>PARALLAX</a><span class="phase">WORLD EXPLORER / 05</span></header>
  <button id="open-guide" aria-haspopup="dialog">How to explore</button>
  <dialog id="guide" aria-labelledby="guide-title">
    <div class="eyebrow">WELCOME TO PARALLAX</div>
    <h2 id="guide-title">Your next perspective.</h2>
    <p>Explore real terrain and city buildings from two metres above the ground.</p>
    <ol class="guide-steps">
      <li><strong>Choose a place</strong><p>Pick a featured destination or click the globe. Terrain loads first, then you fly down to eye level.</p></li>
      <li><strong>Look around</strong><p>Drag the scene to look. For head controls, enable your camera after landing. Face the camera and hold still for two seconds to set your centre.</p></li>
      <li><strong>Take a walk</strong><p>Use W/S to move forward or back, A/D to step sideways, and arrow keys to turn. With camera controls, hold an open palm to walk, a fist to stop, or point sideways to turn.</p></li>
    </ol>
    <p class="guide-tip">Press Space or Stop walking at any time. Keep your face well lit; if tracking loses your face or hand, gesture movement stops.</p>
    <p class="privacy">Camera controls are optional. Video is processed on this device, with no recording or audio. Visits and scores are saved by the journal.</p>
    <form method="dialog"><button class="primary" autofocus>Got it · explore the world</button></form>
  </dialog>
  <aside aria-labelledby="explore-title">
    <div class="eyebrow">A DIFFERENT POINT OF VIEW</div>
    <h1 id="explore-title">The world.<br><em>At eye level.</em></h1>
    <p class="intro">Pick a point on the globe.<br>See what it looks like from the ground.</p>
    <div class="section-label">START SOMEWHERE EXTRAORDINARY</div>
    <div class="places">${places.map((p, i) => `<button class="place" data-place="${i}" disabled><span><strong>${p.name}</strong><small>${p.detail}</small></span><span aria-hidden="true">↗</span></button>`).join('')}</div>
    <form id="coordinates">
      <div class="section-label">OR ENTER COORDINATES</div>
      <div class="fields"><label>Latitude<input id="latitude" type="number" step="any" min="-90" max="90" placeholder="48.8556" required></label><label>Longitude<input id="longitude" type="number" step="any" min="-180" max="180" placeholder="2.2985" required></label></div>
      <button id="land" class="primary" disabled>Explore this location <span aria-hidden="true">↗</span></button>
    </form>
    <p class="note">Aerial imagery + terrain + simplified buildings.<br>Building facades are not photographic.</p>
  </aside>
  <div class="top-right"><span class="badge" id="mode">GLOBE VIEW</span><button id="overview" disabled>Back to globe</button></div>
  <div class="reticle" aria-hidden="true" hidden>+</div>
  <section class="tracking-panel" aria-label="Head tracking controls">
    <div class="section-label">LOOK WITH YOUR HEAD. WALK WITH YOUR HAND.</div>
    <div class="detection-indicators"><span id="face-indicator">Face · off</span><span id="hand-indicator">Hand · off</span></div>
    <p id="tracking-status" role="status">Camera off · land at a location to use head tracking.</p>
    <video id="camera-preview" muted playsinline aria-label="Mirrored webcam preview" hidden></video>
    <progress id="calibration" max="1" value="0" aria-label="Calibration progress" hidden></progress>
    <button id="tracking-toggle" class="primary" disabled>Enable camera controls</button>
    <button id="recalibrate" hidden>Recalibrate centre</button>
    <p id="hand-status" role="status">Hand: camera off</p>
    <p id="walking-status" role="status">Land at a location to walk.</p>
    <button id="stop-walking" disabled>Stop walking · Space</button>
    <p class="control-guide">Hold an open palm to walk. Make a fist to stop.<br>Point left or right to turn in place.<br>Keyboard: W/S forward/back · A/D sideways<br>Arrow keys turn · drag to look with camera off.</p>
    <details><summary>Tracking settings</summary>
      <label>Sensitivity <output id="sensitivity-value">2×</output><input id="sensitivity" type="range" min="0.5" max="4" step="0.1" value="2"></label>
      <label>Dead zone <output id="deadzone-value">2°</output><input id="deadzone" type="range" min="0" max="6" step="0.5" value="2"></label>
      <label>Smoothing <output id="smoothing-value">140 ms</output><input id="smoothing" type="range" min="40" max="400" step="20" value="140"></label>
    </details>
    <p class="privacy">Video stays on your device. No recording or audio.</p>
  </section>
  <section class="status-card" aria-label="Explorer status"><span class="status-dot"></span><div><p id="status" role="status">Connecting to the world…</p><p id="location">Drag to orbit · Scroll to zoom · Click to land</p></div><span id="stream" hidden>STREAMING</span></section>
  <div id="error" role="alert" hidden><strong>We couldn’t complete that request.</strong><p id="error-message"></p><button id="retry">Retry connection</button><button id="dismiss-error">Dismiss</button></div>
`

const status = document.querySelector<HTMLElement>('#status')!
const locationLabel = document.querySelector<HTMLElement>('#location')!
const errorPanel = document.querySelector<HTMLElement>('#error')!
const overviewButton = document.querySelector<HTMLButtonElement>('#overview')!
const latitude = document.querySelector<HTMLInputElement>('#latitude')!
const longitude = document.querySelector<HTMLInputElement>('#longitude')!
const retryButton = document.querySelector<HTMLButtonElement>('#retry')!
let viewer: Viewer | undefined
let walker: Walker | undefined
let handler: ScreenSpaceEventHandler | undefined
let ready = false
let starting = false
let mode: 'globe' | 'landing' | 'ground' = 'globe'
let revision = 0
let disposed = false
let removeProgress: (() => void) | undefined
let removeTilesProgress: (() => void) | undefined
let terrainPending = 0
let buildingsPending = 0
let renderingFailed = false
let flightTimer: ReturnType<typeof setTimeout> | undefined
let streamingTimer: ReturnType<typeof setTimeout> | undefined
let aerialLayer: ImageryLayer | undefined
let imageryLoading = false
const trackingToggle = document.querySelector<HTMLButtonElement>('#tracking-toggle')!
const recalibrate = document.querySelector<HTMLButtonElement>('#recalibrate')!
const preview = document.querySelector<HTMLVideoElement>('#camera-preview')!
const progress = document.querySelector<HTMLProgressElement>('#calibration')!
let baseHeading = 0
let basePitch = 0
const journal = new SessionHub({
  canExplore: () => ready && !renderingFailed,
  position: () => {
    if (!viewer || mode !== 'ground' || document.hidden) return null
    const point = viewer.camera.positionCartographic
    return { lon: CesiumMath.toDegrees(point.longitude), lat: CesiumMath.toDegrees(point.latitude) }
  },
  land: (place) => { void land(place.lon, place.lat, place.heading, place.name) },
  guessMode: () => { overview(); status.textContent = 'Click the globe to submit your guess' },
  pause: () => { tracker.stop(); walker?.stop() },
  challengeChanged: (active) => {
    document.body.classList.toggle('in-challenge', active)
    if (!active) status.textContent = 'Choose your next perspective'
  },
})
const tracker = new HeadTracker(preview, (message, detected, calibration) => {
  const trackingStatus = document.querySelector('#tracking-status')!
  if (trackingStatus.textContent !== message) trackingStatus.textContent = message
  document.querySelector('.tracking-panel')!.classList.toggle('detected', detected)
  const faceIndicator = document.querySelector<HTMLElement>('#face-indicator')!
  faceIndicator.textContent = !tracker.active ? 'Face · off' : detected ? calibration === 1 ? 'Face · ready' : 'Face · calibrating' : 'Face · waiting'
  faceIndicator.classList.toggle('found', detected)
  if (!tracker.active) document.querySelector('#hand-indicator')!.textContent = 'Hand · off'
  trackingToggle.textContent = tracker.active ? 'Stop camera controls' : 'Enable camera controls'
  trackingToggle.disabled = mode !== 'ground' || renderingFailed
  preview.hidden = !tracker.active
  recalibrate.hidden = !tracker.active
  progress.hidden = !tracker.active || calibration === 1
  progress.value = calibration
}, (offset, calibratedNow) => {
  if (!viewer || mode !== 'ground' || renderingFailed) return
  if (calibratedNow) { baseHeading = viewer.camera.heading; basePitch = viewer.camera.pitch }
  viewer.camera.setView({ orientation: {
    heading: baseHeading + offset.yaw,
    pitch: CesiumMath.clamp(basePitch + offset.pitch, -1.45, 1.45), roll: 0,
  } })
  viewer.scene.requestRender()
}, (gesture) => {
  walker?.gesture(gesture)
  const labels = { none: 'not detected', unknown: 'detected · show an open palm, fist or pointing finger', walk: 'open palm · hold to walk', stop: 'fist · stopped', left: 'pointing left · hold to turn', right: 'pointing right · hold to turn' }
  const handStatus = document.querySelector('#hand-status')!
  const message = `Hand: ${labels[gesture]}`
  if (handStatus.textContent !== message) handStatus.textContent = message
  const handIndicator = document.querySelector<HTMLElement>('#hand-indicator')!
  handIndicator.textContent = gesture === 'none' ? 'Hand · waiting' : 'Hand · detected'
  handIndicator.classList.toggle('found', gesture !== 'none')
})

const guide = document.querySelector<HTMLDialogElement>('#guide')!
function openGuide() {
  tracker.stop()
  walker?.stop()
  guide.showModal()
}
document.querySelector('#open-guide')!.addEventListener('click', openGuide)
guide.addEventListener('close', () => {
  try { localStorage.setItem('parallax-guide-seen', '1') } catch { /* Storage can be disabled. */ }
})
try { if (!localStorage.getItem('parallax-guide-seen')) openGuide() } catch { openGuide() }
document.querySelector('#dismiss-error')!.addEventListener('click', () => { errorPanel.hidden = true })
document.querySelector('#stop-walking')!.addEventListener('click', () => walker?.stop())
trackingToggle.addEventListener('click', () => {
  if (tracker.active) tracker.stop()
  else if (mode === 'ground') void tracker.start()
})
recalibrate.addEventListener('click', () => tracker.calibrate())
for (const [id, key, suffix] of [
  ['sensitivity', 'sensitivity', '×'], ['deadzone', 'deadZoneDegrees', '°'], ['smoothing', 'smoothingMs', ' ms'],
] as const) {
  const input = document.querySelector<HTMLInputElement>(`#${id}`)!
  try {
    const stored = localStorage.getItem(`parallax-setting-${id}`)
    const value = stored === null ? NaN : Number(stored)
    if (Number.isFinite(value) && value >= Number(input.min) && value <= Number(input.max)) {
      input.value = String(value)
      tracker.filter[key] = input.valueAsNumber
      document.querySelector(`#${id}-value`)!.textContent = `${input.value}${suffix}`
    }
  } catch { /* Use defaults when browser storage is unavailable. */ }
  input.addEventListener('input', () => {
    const value = input.valueAsNumber
    tracker.filter[key] = value
    document.querySelector(`#${id}-value`)!.textContent = `${value}${suffix}`
    try { localStorage.setItem(`parallax-setting-${id}`, String(value)) } catch { /* Current-session settings still work. */ }
  })
}
const pauseControls = () => { tracker.stop(); walker?.stop() }
const stopWhenHidden = () => { if (document.hidden) pauseControls() }
const stopOnExit = () => { tracker.stop(); walker?.stop(); journal.endVisit() }
document.addEventListener('visibilitychange', stopWhenHidden)
window.addEventListener('pagehide', stopOnExit)

function clearFlightTimer() {
  clearTimeout(flightTimer)
  flightTimer = undefined
}

function showError(message: string, reconnect = false) {
  document.querySelector('#error-message')!.textContent = message
  errorPanel.hidden = false
  retryButton.hidden = !reconnect
}
function controls(enabled: boolean) {
  document.querySelectorAll<HTMLButtonElement>('[data-place], #land').forEach((button) => { button.disabled = !enabled })
}
function setMode(next: typeof mode) {
  if (mode === 'ground' && next !== 'ground') journal.endVisit()
  mode = next
  walker?.setEnabled(next === 'ground')
  document.querySelector<HTMLButtonElement>('#stop-walking')!.disabled = next !== 'ground'
  if (next !== 'ground') document.querySelector('#walking-status')!.textContent = 'Land at a location to walk.'
  if (next !== 'ground' && tracker.active) tracker.stop()
  trackingToggle.disabled = next !== 'ground' || renderingFailed
  document.querySelector('#mode')!.textContent = next === 'globe' ? 'GLOBE VIEW' : next === 'landing' ? 'IN TRANSIT' : 'AT EYE LEVEL'
  document.querySelector<HTMLElement>('.reticle')!.hidden = next !== 'ground'
  document.body.classList.toggle('on-ground', next === 'ground')
  if (viewer) viewer.scene.screenSpaceCameraController.enableInputs = next === 'globe'
}
function updateStreaming() {
  const stream = document.querySelector<HTMLElement>('#stream')!
  const pending = terrainPending + buildingsPending
  stream.hidden = pending === 0
  if (!pending) {
    clearTimeout(streamingTimer)
    streamingTimer = undefined
    stream.textContent = 'Loading scenery…'
  } else if (!streamingTimer) {
    stream.textContent = 'Loading scenery…'
    streamingTimer = setTimeout(() => {
      stream.textContent = 'Scenery is taking longer · you can still look around'
    }, 12_000)
  }
}
function overview() {
  if (!viewer || !ready) return
  revision++
  clearFlightTimer()
  viewer.camera.cancelFlight()
  setMode('globe')
  controls(true)
  status.textContent = 'Choose your next perspective'
  locationLabel.textContent = 'Drag to orbit · Scroll to zoom · Click to land'
  errorPanel.hidden = true
  viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(10, 25, 20_000_000), orientation: { heading: 0, pitch: -CesiumMath.PI_OVER_TWO, roll: 0 }, duration: 1.8 })
}
async function land(lon: number, lat: number, heading = 0, name = 'Selected location') {
  if (!viewer || !ready) return
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    showError('Enter a latitude from −90 to 90 and a longitude from −180 to 180.')
    return
  }
  const current = ++revision
  clearFlightTimer()
  const world = viewer
  world.camera.cancelFlight()
  setMode('landing')
  controls(false)
  errorPanel.hidden = true
  status.textContent = 'Finding the ground beneath your feet…'
  latitude.value = lat.toFixed(5)
  longitude.value = lon.toFixed(5)
  locationLabel.textContent = `${lat.toFixed(5)}°, ${lon.toFixed(5)}°`
  try {
    const [point] = await withTimeout(sampleTerrainMostDetailed(world.terrainProvider, [Cartographic.fromDegrees(lon, lat)], true), 20_000)
    if (disposed || current !== revision) return
    if (!Number.isFinite(point.height)) throw new Error('No terrain height')
    status.textContent = `Arriving at ${name}…`
    flightTimer = setTimeout(() => {
      if (disposed || current !== revision) return
      revision++
      world.camera.cancelFlight()
      setMode('globe')
      controls(true)
      status.textContent = 'Landing interrupted'
      showError('The flight did not finish. Return to the globe and try again.')
    }, 12_000)
    world.camera.flyTo({
      destination: Cartesian3.fromDegrees(lon, lat, point.height + 2),
      orientation: { heading: CesiumMath.toRadians(heading), pitch: 0, roll: 0 },
      duration: 3,
      complete: () => {
        if (disposed || current !== revision) return
        clearFlightTimer()
        setMode('ground')
        controls(true)
        void journal.beginVisit(name, lon, lat)
        status.textContent = `${name} · 2 m above terrain`
        locationLabel.textContent = `${lat.toFixed(5)}°, ${lon.toFixed(5)}° · Drag to look around`
      },
      cancel: () => {
        if (disposed || current !== revision) return
        clearFlightTimer()
        setMode('globe')
        controls(true)
        status.textContent = 'Flight cancelled. Choose another location.'
      },
    })
  } catch {
    if (disposed || current !== revision) return
    clearFlightTimer()
    setMode('globe')
    controls(true)
    status.textContent = 'Could not determine ground height'
    showError('Terrain could not be loaded within 20 seconds or the request failed. Check your connection and try another point. No approximate landing was used.')
  }
}

async function start() {
  if (starting || disposed || renderingFailed) return
  starting = true
  ready = false
  controls(false)
  overviewButton.disabled = true
  retryButton.disabled = true
  errorPanel.hidden = true
  status.textContent = 'Connecting to terrain and buildings…'
  try {
    if (!viewer) {
      viewer = new Viewer('world', {
        baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false,
        sceneModePicker: false, navigationHelpButton: false, animation: false,
        timeline: false, fullscreenButton: false, selectionIndicator: false,
        infoBox: false, scene3DOnly: true, requestRenderMode: true,
        showRenderLoopErrors: false,
      })
      viewer.scene.globe.baseColor = Color.fromCssColorString('#345967')
      viewer.scene.globe.depthTestAgainstTerrain = true
      viewer.camera.setView({ destination: Cartesian3.fromDegrees(10, 25, 20_000_000) })
      viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK)
      const world = viewer
      world.canvas.tabIndex = 0
      world.canvas.addEventListener('pointerdown', () => world.canvas.focus())
      walker = new Walker(world, (angle) => { baseHeading += angle }, (message) => {
        document.querySelector('#walking-status')!.textContent = message
        const point = world.camera.positionCartographic
        locationLabel.textContent = journal.activeChallenge ? 'Mystery location · reopen the journal to guess' : `${CesiumMath.toDegrees(point.latitude).toFixed(5)}°, ${CesiumMath.toDegrees(point.longitude).toFixed(5)}° · WASD to walk`
      })
      world.scene.renderError.addEventListener(() => {
        if (disposed || renderingFailed) return
        renderingFailed = true
        ready = false
        revision++
        clearFlightTimer()
        world.camera.cancelFlight()
        setMode('globe')
        controls(false)
        overviewButton.disabled = true
        terrainPending = buildingsPending = 0
        updateStreaming()
        status.textContent = 'Rendering stopped'
        retryButton.textContent = 'Reload explorer'
        retryButton.disabled = false
        showError('The graphics engine stopped. Reload the explorer. If this repeats, try a browser with hardware acceleration enabled.', true)
      })
      void createOverviewImagery().then((provider) => {
        if (!disposed) world.imageryLayers.add(new ImageryLayer(provider), 0)
      }).catch(() => { /* A plain globe remains usable if bundled imagery fails. */ })
      handler = new ScreenSpaceEventHandler(viewer.canvas)
      handler.setInputAction((click: { position: Cartesian2 }) => {
        if (!ready || mode !== 'globe') return
        const ray = world.camera.getPickRay(click.position)
        const position = ray && world.scene.globe.pick(ray, world.scene)
        if (!position) return
        const point = Cartographic.fromCartesian(position)
        if (journal.pickingGuess) { void journal.submitGuess(CesiumMath.toDegrees(point.longitude), CesiumMath.toDegrees(point.latitude)); return }
        if (journal.activeChallenge) { status.textContent = 'Reopen the journal to make your guess or exit the challenge'; return }
        void land(CesiumMath.toDegrees(point.longitude), CesiumMath.toDegrees(point.latitude))
      }, ScreenSpaceEventType.LEFT_CLICK)
      let dragging = false
      handler.setInputAction(() => { dragging = mode === 'ground' && !tracker.active }, ScreenSpaceEventType.LEFT_DOWN)
      handler.setInputAction(() => { dragging = false }, ScreenSpaceEventType.LEFT_UP)
      world.canvas.addEventListener('pointerleave', () => { dragging = false })
      handler.setInputAction((movement: { startPosition: Cartesian2; endPosition: Cartesian2 }) => {
        if (!dragging || mode !== 'ground' || tracker.active) return
        const dx = movement.endPosition.x - movement.startPosition.x
        const dy = movement.endPosition.y - movement.startPosition.y
        world.camera.setView({ orientation: {
          heading: world.camera.heading - dx * .003,
          pitch: CesiumMath.clamp(world.camera.pitch + dy * .003, -1.45, 1.45), roll: 0,
        } })
      }, ScreenSpaceEventType.MOUSE_MOVE)
      removeProgress = viewer.scene.globe.tileLoadProgressEvent.addEventListener((pending: number) => { terrainPending = pending; updateStreaming() })
    }
    const source = await withTimeout(createWorldSource(), 30_000, (late) => late.tileset.destroy())
    if (disposed || renderingFailed) { source.tileset.destroy(); return }
    viewer.terrainProvider = source.terrainProvider
    viewer.scene.primitives.add(source.tileset)
    void loadGroundImagery()
    removeTilesProgress = source.tileset.loadProgress.addEventListener((pending: number, processing: number) => { buildingsPending = pending + processing; updateStreaming() })
    source.tileset.tileFailed.addEventListener(() => { showError('Some buildings could not load. You can keep exploring the terrain. Check your connection and try this location again later.') })
    ready = true
    controls(true)
    overviewButton.disabled = false
    status.textContent = 'Choose your first perspective'
    viewer.scene.requestRender()
  } catch {
    if (disposed || renderingFailed) return
    status.textContent = 'World connection unavailable'
    showError('The world could not connect within 30 seconds, or a map request failed. Check your connection and retry. If this repeats, check the Cesium token and asset permissions in the project setup.', true)
  } finally {
    starting = false
    retryButton.disabled = false
  }
}

async function loadGroundImagery() {
  if (!viewer || aerialLayer || imageryLoading) return
  imageryLoading = true
  try {
    const provider = await withTimeout(createGroundImagery(), 20_000)
    if (disposed || renderingFailed) return
    let reported = false
    provider.errorEvent.addEventListener(() => {
      if (reported || disposed) return
      reported = true
      showError('Some aerial images could not load. Check your connection. Terrain and buildings remain available.')
    })
    aerialLayer = new ImageryLayer(provider)
    viewer.imageryLayers.add(aerialLayer)
    viewer.scene.requestRender()
  } catch {
    if (!disposed && !renderingFailed) showError('Detailed aerial imagery is unavailable. The low-detail globe image is showing instead. Check your connection and Cesium imagery access, then reload to retry.')
  } finally {
    imageryLoading = false
  }
}

document.querySelector('.places')!.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-place]')
  if (!button || button.disabled || journal.activeChallenge) return
  const p = places[Number(button.dataset.place)]
  void land(p.lon, p.lat, p.heading, p.name)
})
void fetch('/api/places', { signal: AbortSignal.timeout(5000) }).then(async response => {
  if (!response.ok) return
  const featured = await response.json() as typeof places
  if (!Array.isArray(featured) || !featured.length || disposed) return
  places = featured
  const container = document.querySelector('.places')!
  container.replaceChildren()
  for (const [index, place] of places.entries()) {
    const button = document.createElement('button')
    button.className = 'place'; button.dataset.place = String(index); button.disabled = !ready || mode === 'landing'
    const label = document.createElement('span'), title = document.createElement('strong'), detail = document.createElement('small')
    title.textContent = place.name; detail.textContent = place.detail
    label.append(title, detail); button.append(label); container.append(button)
  }
}).catch(() => { /* Keep bundled featured places when offline. */ })
document.querySelector('#coordinates')!.addEventListener('submit', (event) => {
  event.preventDefault()
  if (journal.activeChallenge) return
  void land(longitude.valueAsNumber, latitude.valueAsNumber)
})
overviewButton.addEventListener('click', overview)
retryButton.addEventListener('click', () => {
  if (renderingFailed) window.location.reload()
  else void start()
})
if (import.meta.hot) import.meta.hot.dispose(() => {
  disposed = true
  journal.dispose()
  tracker.stop()
  walker?.destroy()
  document.removeEventListener('visibilitychange', stopWhenHidden)
  window.removeEventListener('pagehide', stopOnExit)
  revision++
  clearFlightTimer()
  clearTimeout(streamingTimer)
  removeProgress?.()
  removeTilesProgress?.()
  handler?.destroy()
  viewer?.destroy()
})
void start()
