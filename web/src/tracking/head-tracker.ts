import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { PoseFilter, poseFromMatrix } from './pose.ts'
import type { Pose } from './pose.ts'
import { withTimeout } from '../timeout.ts'

export class HeadTracker {
  readonly filter = new PoseFilter()
  private generation = 0
  private stream?: MediaStream
  private model?: FaceLandmarker
  private frame = 0
  private lastFrame = -1
  private lastRun = 0
  active = false
  private video: HTMLVideoElement
  private report: (text: string, detected: boolean, progress: number) => void
  private onPose: (pose: Pose, calibratedNow: boolean) => void

  constructor(video: HTMLVideoElement, report: HeadTracker['report'], onPose: HeadTracker['onPose']) {
    this.video = video
    this.report = report
    this.onPose = onPose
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
      await withTimeout(this.video.play(), 10_000)
      if (generation !== this.generation) return
      this.report('Loading the face model on your device…', false, 0)
      const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
      const files = await withTimeout(FilesetResolver.forVisionTasks('/vision/wasm'), 30_000)
      if (generation !== this.generation) return
      const loading = FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO', numFaces: 1, outputFacialTransformationMatrixes: true,
        minFaceDetectionConfidence: .6, minFacePresenceConfidence: .6, minTrackingConfidence: .6,
      })
      void loading.then((model) => { if (generation !== this.generation) model.close() }, () => {})
      const model = await withTimeout(loading, 45_000)
      if (generation !== this.generation) return
      this.model = model
      this.calibrate()
      this.lastFrame = -1
      this.lastRun = 0
      this.frame = requestAnimationFrame(this.tick)
    } catch (error) {
      if (generation !== this.generation) return
      this.stop()
      const name = error instanceof Error ? error.name : ''
      const message = name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in your browser, then retry.'
        : name === 'NotFoundError' ? 'No webcam found. Connect a camera and retry.'
        : name === 'NotReadableError' ? 'Camera is busy or unavailable. Close other camera apps and retry.'
        : 'Tracking could not start. Check your camera, connection and local model files, then retry.'
      this.report(message, false, 0)
    }
  }

  calibrate() {
    this.filter.calibrate()
    this.report('Look straight ahead and hold still for two seconds.', false, 0)
  }

  private tick = (now: number) => {
    if (!this.active || !this.model) return
    try {
      // Detect only new video frames, at most 20 times per second.
      if (now - this.lastRun >= 50 && this.video.readyState >= 2 && this.video.currentTime !== this.lastFrame) {
        this.lastRun = now
        this.lastFrame = this.video.currentTime
        const result = this.model.detectForVideo(this.video, now)
        const pose = poseFromMatrix(result.facialTransformationMatrixes[0])
        const filtered = this.filter.update(pose, now)
        if (!pose) this.report('Face not detected. Face the camera and improve the lighting.', false, 0)
        else if (!filtered.offset) this.report(`Hold still, looking straight ahead… ${Math.round(filtered.progress * 100)}%`, true, filtered.progress)
        else {
          this.report('Head detected · turn gently to look around', true, 1)
          this.onPose(filtered.offset, filtered.calibratedNow)
        }
      } else if (this.lastRun && now - this.lastRun > 2000) {
        this.filter.update(null, now)
        this.report('Waiting for camera frames. Check your webcam connection.', false, 0)
      }
      this.frame = requestAnimationFrame(this.tick)
    } catch {
      this.stop()
      this.report('Tracking stopped after a processing error. Enable it to retry; mouse look still works.', false, 0)
    }
  }

  stop() {
    this.generation++
    this.active = false
    cancelAnimationFrame(this.frame)
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
    this.video.pause()
    this.video.srcObject = null
    this.model?.close()
    this.model = undefined
    this.filter.calibrate()
    this.report('Camera off · land at a location to use head tracking.', false, 0)
  }
}
