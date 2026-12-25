import { PoseFilter } from './pose.ts'
import { VisionClient } from './vision-client.ts'
import type { Pose } from './pose.ts'
import { withTimeout } from '../timeout.ts'
import type { Gesture } from './gestures.ts'

export class HeadTracker {
  readonly filter = new PoseFilter()
  private generation = 0
  private stream?: MediaStream
  private vision?: VisionClient
  private frame = 0
  private lastFrame = -1
  private lastRun = 0
  private startedAt = 0
  active = false
  private video: HTMLVideoElement
  private report: (text: string, detected: boolean, progress: number) => void
  private onPose: (pose: Pose, calibratedNow: boolean) => void
  private onGesture: (gesture: Gesture) => void

  constructor(video: HTMLVideoElement, report: HeadTracker['report'], onPose: HeadTracker['onPose'], onGesture: HeadTracker['onGesture'] = () => {}) {
    this.video = video
    this.report = report
    this.onPose = onPose
    this.onGesture = onGesture
  }

  async start() {
    this.stop()
    const generation = this.generation
    this.active = true
    this.report('Allow camera access to begin. Audio is not requested.', false, 0)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use localhost or HTTPS in a browser with webcam support.')
      const request = navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20, max: 30 } }, audio: false })
      // A permission prompt can resolve after Stop; release that late stream too.
      void request.then((stream) => { if (generation !== this.generation) stream.getTracks().forEach((track) => track.stop()) }, () => {})
      const stream = await withTimeout(request, 60_000)
      if (generation !== this.generation) return
      this.stream = stream
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (generation === this.generation) { this.stop(); this.report('Camera disconnected. Enable tracking to retry.', false, 0) }
      })
      this.video.srcObject = stream
      this.video.muted = true
      await withTimeout(this.video.play(), 10_000)
      if (generation !== this.generation) return
      this.report('Starting head tracking in the background…', false, 0)
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
        throw new Error('This browser lacks background vision support. Use an up-to-date browser with OffscreenCanvas support.')
      }
      const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' })
      this.vision = new VisionClient(worker, (message) => {
        if (generation === this.generation) this.report(message, false, 0)
      })
      await this.vision.request('init', 60_000)
      if (generation !== this.generation) return
      this.calibrate()
      this.lastFrame = -1
      this.lastRun = 0
      this.startedAt = performance.now()
      this.frame = requestAnimationFrame(this.tick)
    } catch (error) {
      if (generation !== this.generation) return
      this.stop()
      const name = error instanceof Error ? error.name : ''
      const message = name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in your browser, then retry.'
        : name === 'NotFoundError' ? 'No webcam found. Connect a camera and retry.'
        : name === 'NotReadableError' ? 'Camera is busy or unavailable. Close other camera apps and retry.'
        : error instanceof Error ? error.message : 'Tracking could not start. Check your camera and retry.'
      this.report(`${message} You can still drag to look and use WASD to walk.`, false, 0)
    }
  }

  calibrate() {
    this.onGesture('none')
    this.filter.calibrate()
    this.report('Look straight ahead and hold still for two seconds.', false, 0)
  }

  private tick = async (now: number) => {
    if (!this.active || !this.vision) return
    if (!document.hasFocus()) {
      this.onGesture('none')
      this.filter.update(null, now)
      this.report('Camera controls paused. Return to this window to continue.', false, 0)
      this.frame = requestAnimationFrame(this.tick)
      return
    }
    const generation = this.generation
    try {
      // Detect only new video frames, at most 20 times per second.
      if (now - this.lastRun >= 50 && this.video.readyState >= 2 && this.video.currentTime !== this.lastFrame) {
        this.lastRun = now
        this.lastFrame = this.video.currentTime
        const capture = createImageBitmap(this.video)
        void capture.then((bitmap) => { if (generation !== this.generation) bitmap.close() }, () => {})
        const bitmap = await withTimeout(capture, 5000)
        if (generation !== this.generation) return
        const result = await this.vision.request('frame', 5000, bitmap, now)
        if (generation !== this.generation) return
        if (!document.hasFocus()) {
          this.onGesture('none')
          this.frame = requestAnimationFrame(this.tick)
          return
        }
        const pose = result?.pose ?? null
        const filtered = this.filter.update(pose, now)
        // Gestures cannot move the camera during calibration or face loss.
        this.onGesture(filtered.offset && performance.now() - now < 600 ? result?.gesture ?? 'none' : 'none')
        if (!pose) this.report('Face not detected. Face a light, keep your whole face in view, and avoid a bright window behind you. Gesture walking is paused.', false, 0)
        else if (!filtered.offset) this.report(`Hold still, looking straight ahead… ${Math.round(filtered.progress * 100)}%`, true, filtered.progress)
        else {
          this.report('Head detected · turn gently to look around', true, 1)
          this.onPose(filtered.offset, filtered.calibratedNow)
        }
      } else if (now - (this.lastRun || this.startedAt) > 2000) {
        this.onGesture('none')
        this.filter.update(null, now)
        this.report('Waiting for camera frames. Check your webcam connection.', false, 0)
      }
      this.frame = requestAnimationFrame(this.tick)
    } catch (error) {
      if (generation !== this.generation) return
      this.stop()
      this.report(error instanceof Error ? error.message : 'Tracking stopped. Enable it to retry; mouse look still works.', false, 0)
    }
  }

  stop() {
    this.onGesture('none')
    this.generation++
    this.active = false
    cancelAnimationFrame(this.frame)
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
    this.video.pause()
    this.video.srcObject = null
    this.vision?.close()
    this.vision = undefined
    this.filter.calibrate()
    this.report('Camera off · land at a location to use head tracking.', false, 0)
  }
}
