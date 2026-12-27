import { Cartesian3, Cartographic } from 'cesium'
import type { Viewer } from 'cesium'
import { walkingStep } from './motion.ts'
import { GestureGate } from '../tracking/gestures.ts'
import type { Gesture } from '../tracking/gestures.ts'
import { withTimeout } from '../timeout.ts'
import { terrainSurface } from './surface.ts'
import type { GroundSurface } from './surface.ts'

export class Walker {
  private world: Viewer
  private onTurn: (angle: number) => void
  private report: (message: string) => void
  private keys = new Set<string>()
  private gestures = new GestureGate()
  private enabled = false
  private frame = 0
  private lastTime = 0
  private lastReport = 0
  private generation = 0
  private sampling = false
  private lastSampleTime = 0
  private sample?: Cartographic
  private total = 0
  private lastMessage = ''
  private surface: GroundSurface

  constructor(world: Viewer, onTurn: Walker['onTurn'], report: Walker['report'], surface = terrainSurface(world)) {
    this.world = world
    this.onTurn = onTurn
    this.report = report
    this.surface = surface
    window.addEventListener('keydown', this.keyDown)
    window.addEventListener('keyup', this.keyUp)
    window.addEventListener('blur', this.stop)
    document.addEventListener('focusin', this.focus)
  }
  setEnabled(enabled: boolean) {
    this.stop()
    this.enabled = enabled
    this.generation++
    this.sample = undefined
    this.sampling = false
    this.lastSampleTime = 0
    this.total = 0
    this.lastMessage = ''
    this.lastReport = 0
    cancelAnimationFrame(this.frame)
    if (enabled) {
      const point = this.world.camera.positionCartographic
      this.sample = new Cartographic(point.longitude, point.latitude, point.height - 2)
      this.lastTime = performance.now()
      this.frame = requestAnimationFrame(this.tick)
    }
  }
  gesture(gesture: Gesture) { if (this.enabled) this.gestures.update(gesture, performance.now()) }
  stop = () => { this.keys.clear(); this.gestures.reset(true) }
  private focus = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement && event.target.matches('input,textarea,select,button,summary,a[href],dialog,[contenteditable]')) this.stop()
  }
  private keyDown = (event: KeyboardEvent) => {
    if (!this.enabled || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return
    if (event.target instanceof HTMLElement && event.target.closest('dialog,input,textarea,select,button,summary,a[href],[contenteditable]')) return
    if (event.code === 'Space') { event.preventDefault(); this.stop(); return }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault()
      this.keys.add(event.code)
    }
  }
  private keyUp = (event: KeyboardEvent) => { this.keys.delete(event.code) }
  private tick = (now: number) => {
    if (!this.enabled) return
    const dt = Math.min(.05, (now - this.lastTime) / 1000)
    this.lastTime = now
    const gesture = this.gestures.current(now)
    const fist = gesture === 'stop'
    const keyboard = this.keys.size > 0
    const forward = fist ? 0 : keyboard ? Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS')) : Number(gesture === 'walk')
    const strafe = fist ? 0 : Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
    const turn = fist ? 0 : keyboard ? Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft')) : Number(gesture === 'right') - Number(gesture === 'left')
    // No terrain lookups, coordinate conversions or camera writes at rest.
    // The landing sample already establishes our eye height.
    if (!forward && !strafe && !turn) {
      this.publish('Stopped', now)
      this.frame = requestAnimationFrame(this.tick)
      return
    }
    const camera = this.world.camera
    if (turn) {
      const angle = turn * .65 * dt
      this.onTurn(angle)
      camera.setView({ orientation: { heading: camera.heading + angle, pitch: camera.pitch, roll: 0 } })
    }
    const current = camera.positionCartographic
    const next = walkingStep(current.longitude, current.latitude, camera.heading, forward, strafe, dt)
    const position = new Cartographic(next.longitude, next.latitude)
    let ground = this.surface.height(position)
    const distanceFromSample = this.sample ? Cartesian3.distance(Cartesian3.fromRadians(position.longitude, position.latitude), Cartesian3.fromRadians(this.sample.longitude, this.sample.latitude)) : Infinity
    if (this.surface.refineLoadedHeight && this.sample && distanceFromSample < 2) {
      const sampleGround = this.surface.height(this.sample)
      if (Number.isFinite(ground) && Number.isFinite(sampleGround)) ground! += this.sample.height - sampleGround!
      else if (next.distance === 0) ground = this.sample.height
    }
    const blocked = !Number.isFinite(ground)
    if (!blocked) {
      // Match the loaded surface every frame. Detailed samples refine it at 1 Hz.
      position.height = ground! + 2
      if (next.distance > 0 || Math.abs(position.height - current.height) > .02) {
        camera.setView({ destination: Cartesian3.fromRadians(position.longitude, position.latitude, position.height), orientation: { heading: camera.heading, pitch: camera.pitch, roll: 0 } })
        this.total += next.distance
        this.world.scene.requestRender()
      }
    }
    // Landing already supplied a detailed height. Refine only after moving or
    // when terrain is missing, rather than querying the same point while idle.
    if (!this.sampling && now - this.lastSampleTime > 1000 && (distanceFromSample >= 1 || blocked)) {
      this.sampling = true
      this.lastSampleTime = now
      const generation = this.generation
      void withTimeout(this.surface.sample(position), 4000)
        .then(point => { if (generation === this.generation && Number.isFinite(point.height)) this.sample = point })
        .catch(() => { /* Keep using cached terrain; never invent a height. */ })
        .finally(() => { if (generation === this.generation) this.sampling = false })
    }
    this.publish(blocked ? 'Waiting for ground detail' : forward || strafe ? 'Walking' : 'Turning', now)
    if (turn) this.world.scene.requestRender()
    this.frame = requestAnimationFrame(this.tick)
  }
  private publish(state: string, now: number) {
    if (now - this.lastReport < 200) return
    this.lastReport = now
    const message = `${state} · ${this.total.toFixed(1)} m walked`
    if (message !== this.lastMessage) { this.lastMessage = message; this.report(message) }
  }
  destroy() {
    this.setEnabled(false)
    window.removeEventListener('keydown', this.keyDown)
    window.removeEventListener('keyup', this.keyUp)
    window.removeEventListener('blur', this.stop)
    document.removeEventListener('focusin', this.focus)
  }
}
