// Cap only the WebGL drawing buffer. HTML controls remain at native resolution.
// A full-detail option lets users favour sharpness on more capable hardware.
export function renderScale(width: number, height: number, fullDetail = false) {
  if (fullDetail || width <= 0 || height <= 0) return 1
  return Math.max(.65, Math.min(1, Math.sqrt(2_073_600 / (width * height))))
}

// One inference is in flight at a time. Leave CPU headroom between captures
// when face + hand detection cannot keep up with the nominal 20 Hz rate.
export class VisionPacer {
  interval = 50
  private average = 0
  observe(milliseconds: number) {
    this.average = this.average ? this.average * .75 + milliseconds * .25 : milliseconds
    this.interval = Math.max(50, Math.min(1000, this.average / .65))
  }
  reset() { this.interval = 50; this.average = 0 }
}

// Request-render mode skips drawing, but Cesium still performs scene updates.
// Keep those inexpensive at rest and restore the interactive rate immediately.
export class SceneCadence {
  private activeUntil = 0
  wake(now: number) { this.activeUntil = now + 1500 }
  rate(now: number, busy: boolean) {
    return busy || now < this.activeUntil ? 60 : 10
  }
}
