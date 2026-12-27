import 'cesium/Build/Cesium/Widgets/widgets.css'
import './style.css'
import { Cartesian2, Cartesian3, Cartographic, Color, ImageryLayer, Math as CesiumMath, ScreenSpaceEventHandler, ScreenSpaceEventType, Viewer } from 'cesium'
import { createOverviewImagery, createGroundImagery, createWorldSource, scenery } from './config/tiles'
import { meshSurface, terrainSurface } from './movement/surface'
import type { GroundSurface } from './movement/surface'
import { withTimeout } from './timeout'
import { HeadTracker } from './tracking/head-tracker'
import { Walker } from './movement/walker'
import { SessionHub } from './session'
import { explorerShell } from './ui/shell'
import { ExplorerPanels } from './ui/panels'
import { renderScale, SceneCadence } from './performance'
import { createIcons, Compass, MapPin, SlidersHorizontal, CircleHelp, BookOpen, X, Camera, Globe, Square } from 'lucide'

let places = [
  { name: 'San Francisco', detail: 'Embarcadero waterfront', lon: -122.3933, lat: 37.7955, heading: 315 },
  { name: 'Paris', detail: 'Champ de Mars', lon: 2.2985, lat: 48.8556, heading: 325 },
  { name: 'Grand Canyon', detail: 'Mather Point', lon: -112.1078, lat: 36.0617, heading: 0 },
]

document.querySelector<HTMLDivElement>('#app')!.innerHTML = explorerShell(places)

const status = document.querySelector<HTMLElement>('#status')!
const locationLabel = document.querySelector<HTMLElement>('#location')!
const errorPanel = document.querySelector<HTMLElement>('#error')!
const overviewButton = document.querySelector<HTMLButtonElement>('#overview')!
const latitude = document.querySelector<HTMLInputElement>('#latitude')!
const longitude = document.querySelector<HTMLInputElement>('#longitude')!
const retryButton = document.querySelector<HTMLButtonElement>('#retry')!
let viewer: Viewer | undefined
let surface: GroundSurface | undefined
const photographic = scenery === 'photorealistic'
document.querySelector('#scenery-note')!.textContent = photographic
  ? 'Photographic 3D scenery. Coverage and detail vary; some landing points may be rooftops.'
  : 'Aerial imagery, terrain and simplified buildings. Building facades are not photographic.'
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
const sceneCadence = new SceneCadence()
let cadenceTimer: ReturnType<typeof setInterval> | undefined
let removeCameraActivity: (() => void) | undefined
function updateCadence() {
  if (!viewer || disposed) return
  const busy = mode === 'landing' || tracker.active || terrainPending + buildingsPending > 0
  const rate = sceneCadence.rate(performance.now(), busy)
  if (viewer.targetFrameRate !== rate) viewer.targetFrameRate = rate
}
function wakeScene() {
  sceneCadence.wake(performance.now())
  updateCadence()
}
const wakeOnDrag = (event: PointerEvent) => { if (event.buttons) wakeScene() }
window.addEventListener('pointerdown', wakeScene, { passive: true })
window.addEventListener('pointermove', wakeOnDrag, { passive: true })
window.addEventListener('wheel', wakeScene, { passive: true })
window.addEventListener('keydown', wakeScene)
const renderQuality = document.querySelector<HTMLSelectElement>('#render-quality')!
try { if (localStorage.getItem('parallax-render-quality') === 'full') renderQuality.value = 'full' } catch { /* Use balanced mode. */ }
function resizeRenderer() {
  if (!viewer || disposed) return
  const scale = renderScale(window.innerWidth, window.innerHeight, renderQuality.value === 'full')
  if (viewer.resolutionScale !== scale) {
    viewer.resolutionScale = scale
    viewer.scene.requestRender()
  }
}
renderQuality.addEventListener('change', () => {
  try { localStorage.setItem('parallax-render-quality', renderQuality.value) } catch { /* Session preference still works. */ }
  resizeRenderer()
})
window.addEventListener('resize', resizeRenderer)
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
    document.querySelector<HTMLButtonElement>('#open-places')!.disabled = active
    if (active) panels.show(null)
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
  const cameraState = document.querySelector<HTMLElement>('#camera-state')!
  const cameraLabel = !tracker.active ? 'Camera off' : detected ? calibration === 1 ? 'Head tracking ready' : 'Calibrating…' : 'Camera · waiting for face'
  if (cameraState.textContent !== cameraLabel) cameraState.textContent = cameraLabel
  cameraState.classList.toggle('found', detected && calibration === 1)
  document.querySelector<HTMLElement>('#quick-stop-camera')!.hidden = !tracker.active
  if (tracker.active) document.querySelector<HTMLElement>('#next-step')!.hidden = true
}, (offset, calibratedNow) => {
  if (!viewer || mode !== 'ground' || renderingFailed) return
  if (calibratedNow) { baseHeading = viewer.camera.heading; basePitch = viewer.camera.pitch }
  const heading = baseHeading + offset.yaw
  const pitch = CesiumMath.clamp(basePitch + offset.pitch, -1.45, 1.45)
  if (Math.abs(CesiumMath.negativePiToPi(heading - viewer.camera.heading)) < .0003 && Math.abs(pitch - viewer.camera.pitch) < .0003) return
  viewer.camera.setView({ orientation: {
    heading, pitch, roll: 0,
  } })
  viewer.scene.requestRender()
}, (gesture) => {
  walker?.gesture(gesture)
  const labels = { none: 'not detected', unknown: 'detected · show an open palm, fist or pointing finger', walk: 'open palm · hold to walk', stop: 'fist · stopped', left: 'pointing left · hold to turn', right: 'pointing right · hold to turn' }
  const handStatus = document.querySelector('#hand-status')!
  const message = tracker.active ? `Hand: ${labels[gesture]}` : 'Hand: camera off'
  if (handStatus.textContent !== message) handStatus.textContent = message
  const handIndicator = document.querySelector<HTMLElement>('#hand-indicator')!
  const handLabel = !tracker.active ? 'Hand · off' : gesture === 'none' ? 'Hand · waiting' : 'Hand · detected'
  if (handIndicator.textContent !== handLabel) handIndicator.textContent = handLabel
  handIndicator.classList.toggle('found', gesture !== 'none')
})

const panels = new ExplorerPanels(document, panel => {
  walker?.stop()
  if (panel === 'places') tracker.stop()
  document.querySelector<HTMLElement>('#next-step')!.hidden = true
})
document.querySelector('#main-nav')!.insertBefore(document.querySelector('#open-journal')!, document.querySelector('#open-guide'))
createIcons({ icons: { Compass, MapPin, SlidersHorizontal, CircleHelp, BookOpen, X, Camera, Globe, Square }, attrs: { 'aria-hidden': 'true', focusable: 'false' } })
let groundTipSeen = false
try { groundTipSeen = localStorage.getItem('parallax-ground-tip-seen') === '1' } catch { /* Tip still works without storage. */ }
function dismissGroundTip() {
  document.querySelector<HTMLElement>('#next-step')!.hidden = true
  groundTipSeen = true
  try { localStorage.setItem('parallax-ground-tip-seen', '1') } catch { /* Optional preference. */ }
}
for (const id of ['dismiss-step', 'use-keyboard']) document.querySelector(`#${id}`)!.addEventListener('click', () => { dismissGroundTip(); viewer?.canvas.focus() })
document.querySelector('#setup-camera')!.addEventListener('click', () => {
  dismissGroundTip()
  panels.show('controls', true)
  if (mode === 'ground') void tracker.start()
})

const guide = document.querySelector<HTMLDialogElement>('#guide')!
function openGuide() {
  tracker.stop()
  walker?.stop()
  panels.show(null)
  guide.showModal()
}
document.querySelector('#open-guide')!.addEventListener('click', openGuide)
document.querySelector('#dismiss-error')!.addEventListener('click', () => { errorPanel.hidden = true })
document.querySelector('#stop-walking')!.addEventListener('click', () => walker?.stop())
document.querySelector('#quick-stop-camera')!.addEventListener('click', () => {
  tracker.stop()
  walker?.stop()
  viewer?.canvas.focus()
})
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
  document.querySelector('#world')!.setAttribute('aria-busy', String(next === 'landing' || starting))
  wakeScene()
  walker?.setEnabled(next === 'ground')
  document.querySelector<HTMLButtonElement>('#stop-walking')!.disabled = next !== 'ground'
  if (next !== 'ground') document.querySelector('#walking-status')!.textContent = 'Land at a location to walk.'
  if (next !== 'ground' && tracker.active) tracker.stop()
  trackingToggle.disabled = next !== 'ground' || renderingFailed
  document.querySelector('#mode')!.textContent = next === 'globe' ? 'GLOBE VIEW' : next === 'landing' ? 'IN TRANSIT' : 'AT EYE LEVEL'
  document.querySelector<HTMLElement>('.reticle')!.hidden = next !== 'ground'
  document.body.classList.toggle('on-ground', next === 'ground')
  const isGround = next === 'ground'
  for (const id of ['stop-walking', 'walking-status', 'camera-state']) document.querySelector<HTMLElement>(`#${id}`)!.hidden = !isGround
  document.querySelector('#control-context')!.textContent = isGround ? 'Use keyboard controls right away, or enable your camera and hold still for two seconds.' : 'Choose a place first. Camera controls are optional.'
  document.querySelector<HTMLElement>('#next-step')!.hidden = !isGround || groundTipSeen
  panels.show(next === 'globe' && !journal.activeChallenge ? 'places' : null)
  if (isGround) {
    document.querySelector<HTMLElement>('#next-step')!.hidden = groundTipSeen
    viewer?.canvas.focus()
  }
  if (viewer) viewer.scene.screenSpaceCameraController.enableInputs = next === 'globe'
}
function updateStreaming() {
  updateCadence()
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
  if (!viewer || !ready || renderingFailed) return
  revision++
  clearFlightTimer()
  viewer.camera.cancelFlight()
  setMode('globe')
  controls(true)
  status.textContent = 'Choose your next perspective'
  locationLabel.textContent = 'Drag to orbit · Scroll to zoom · Click to land'
  errorPanel.hidden = true
  viewer.camera.flyTo({ destination: Cartesian3.fromDegrees(10, 25, 20_000_000), orientation: { heading: 0, pitch: -CesiumMath.PI_OVER_TWO, roll: 0 }, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1.8 })
}
async function land(lon: number, lat: number, heading = 0, name = 'Selected location') {
  if (!viewer || !surface || !ready || renderingFailed) return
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
    const point = await withTimeout(surface.sample(Cartographic.fromDegrees(lon, lat)), 20_000)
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
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 3,
      complete: () => {
        if (disposed || current !== revision) return
        clearFlightTimer()
        setMode('ground')
        controls(true)
        void journal.beginVisit(name, lon, lat)
        status.textContent = `${name} · 2 m above ${photographic ? 'surface' : 'terrain'}`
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
    showError('The ground surface could not be loaded within 20 seconds or is unavailable here. Check your connection and try another point. No approximate landing was used.')
  }
}

async function start() {
  if (starting || disposed || renderingFailed) return
  starting = true
  document.querySelector('#world')!.setAttribute('aria-busy', 'true')
  ready = false
  controls(false)
  overviewButton.disabled = true
  retryButton.disabled = true
  errorPanel.hidden = true
  status.textContent = photographic ? 'Connecting to photographic 3D scenery…' : 'Connecting to terrain and buildings…'
  try {
    if (!viewer) {
      viewer = new Viewer('world', {
        baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false,
        sceneModePicker: false, navigationHelpButton: false, animation: false,
        timeline: false, fullscreenButton: false, selectionIndicator: false,
        infoBox: false, scene3DOnly: true, requestRenderMode: true,
        // No simulation-time animation: camera changes and arriving tiles
        // request frames themselves. Otherwise the clock redraws an idle view.
        maximumRenderTimeChange: Infinity, targetFrameRate: 60,
        showRenderLoopErrors: false,
      })
      resizeRenderer()
      removeCameraActivity = viewer.camera.changed.addEventListener(wakeScene)
      cadenceTimer = setInterval(updateCadence, 250)
      viewer.scene.globe.baseColor = Color.fromCssColorString('#345967')
      viewer.scene.globe.depthTestAgainstTerrain = true
      viewer.scene.globe.show = !photographic
      viewer.camera.setView({ destination: Cartesian3.fromDegrees(10, 25, 20_000_000) })
      viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(ScreenSpaceEventType.LEFT_DOUBLE_CLICK)
      const world = viewer
      surface = photographic ? meshSurface(world) : terrainSurface(world)
      world.canvas.tabIndex = 0
      world.canvas.addEventListener('pointerdown', () => world.canvas.focus())
      walker = new Walker(world, (angle) => { baseHeading += angle }, (message) => {
        document.querySelector('#walking-status')!.textContent = message
        const point = world.camera.positionCartographic
        const location = journal.activeChallenge ? 'Mystery location · reopen the journal to guess' : `${CesiumMath.toDegrees(point.latitude).toFixed(5)}°, ${CesiumMath.toDegrees(point.longitude).toFixed(5)}° · WASD to walk`
        if (locationLabel.textContent !== location) locationLabel.textContent = location
      }, surface)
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
      if (!photographic) void createOverviewImagery().then((provider) => {
        if (!disposed) world.imageryLayers.add(new ImageryLayer(provider), 0)
      }).catch(() => { /* A plain globe remains usable if bundled imagery fails. */ })
      handler = new ScreenSpaceEventHandler(viewer.canvas)
      handler.setInputAction((click: { position: Cartesian2 }) => {
        if (!ready || mode !== 'globe') return
        const ray = photographic ? undefined : world.camera.getPickRay(click.position)
        const position = photographic
          ? world.scene.pickPositionSupported ? world.scene.pickPosition(click.position) : undefined
          : ray && world.scene.globe.pick(ray, world.scene)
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
      if (!photographic) removeProgress = viewer.scene.globe.tileLoadProgressEvent.addEventListener((pending: number) => { terrainPending = pending; updateStreaming() })
    }
    const source = await withTimeout(createWorldSource(), 30_000, (late) => late.tileset.destroy())
    if (disposed || renderingFailed) { source.tileset.destroy(); return }
    if (source.terrainProvider) viewer.terrainProvider = source.terrainProvider
    viewer.scene.primitives.add(source.tileset)
    if (!photographic) void loadGroundImagery()
    removeTilesProgress = source.tileset.loadProgress.addEventListener((pending: number, processing: number) => { buildingsPending = pending + processing; updateStreaming() })
    let tileFailureReported = false
    source.tileset.tileFailed.addEventListener(() => {
      if (tileFailureReported || disposed) return
      tileFailureReported = true
      showError('Some scenery could not load. Check your connection and try this location again later.')
    })
    ready = true
    controls(true)
    overviewButton.disabled = false
    status.textContent = 'Choose your first perspective'
    viewer.scene.requestRender()
  } catch {
    if (disposed || renderingFailed) return
    status.textContent = 'World connection unavailable'
    showError(photographic
      ? 'Photographic scenery could not connect. Check your connection and Cesium ion access to Google Photorealistic 3D Tiles (asset 2275207), then retry.'
      : 'The world could not connect within 30 seconds, or a map request failed. Check your connection and retry. If this repeats, check the Cesium token and asset permissions in the project setup.', true)
  } finally {
    starting = false
    document.querySelector('#world')!.setAttribute('aria-busy', String(mode === 'landing'))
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
  panels.dispose()
  tracker.stop()
  walker?.destroy()
  document.removeEventListener('visibilitychange', stopWhenHidden)
  window.removeEventListener('pagehide', stopOnExit)
  window.removeEventListener('resize', resizeRenderer)
  window.removeEventListener('pointerdown', wakeScene)
  window.removeEventListener('pointermove', wakeOnDrag)
  window.removeEventListener('wheel', wakeScene)
  window.removeEventListener('keydown', wakeScene)
  clearInterval(cadenceTimer)
  removeCameraActivity?.()
  revision++
  clearFlightTimer()
  clearTimeout(streamingTimer)
  removeProgress?.()
  removeTilesProgress?.()
  handler?.destroy()
  viewer?.destroy()
})
void start()
