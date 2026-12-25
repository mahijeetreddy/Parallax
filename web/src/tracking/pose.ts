export type Pose = { yaw: number; pitch: number }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
export const angleDelta = (value: number, zero: number) => Math.atan2(Math.sin(value - zero), Math.cos(value - zero))

// MediaPipe canonical-to-observed transform is column-major. Its third column
// is the face normal in camera coordinates (+Y up, camera looking down -Z).
export function poseFromMatrix(matrix: { rows: number; columns: number; data: number[] } | undefined): Pose | null {
  if (!matrix || matrix.rows !== 4 || matrix.columns !== 4 || matrix.data.length !== 16 || !matrix.data.every(Number.isFinite)) return null
  const [x, y, z] = matrix.data.slice(8, 11)
  if (Math.hypot(x, y, z) < .001) return null
  return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}
export function deadZone(value: number, threshold: number) {
  return Math.sign(value) * Math.max(0, Math.abs(value) - threshold)
}

export class PoseFilter {
  sensitivity = 2
  deadZoneDegrees = 2
  smoothingMs = 140
  private zero: Pose | null = null
  private anchor: Pose | null = null
  private samples: Pose[] = []
  private began = 0
  private lastSeen = 0
  private filtered: Pose = { yaw: 0, pitch: 0 }

  calibrate() {
    this.zero = null
    this.anchor = null
    this.samples = []
    this.lastSeen = 0
    this.filtered = { yaw: 0, pitch: 0 }
  }

  update(pose: Pose | null, now: number): { progress: number; offset: Pose | null; calibratedNow: boolean } {
    if (!pose) {
      if (!this.zero) { this.anchor = null; this.samples = [] }
      return { progress: 0, offset: null, calibratedNow: false }
    }
    const elapsed = this.lastSeen ? clamp(now - this.lastSeen, 1, 100) : 50
    const interrupted = this.lastSeen !== 0 && now - this.lastSeen > 1500
    this.lastSeen = now
    if (!this.zero) {
      if (!this.anchor || interrupted || Math.abs(angleDelta(pose.yaw, this.anchor.yaw)) > .07 || Math.abs(pose.pitch - this.anchor.pitch) > .07) {
        this.anchor = pose
        this.began = now
        this.samples = []
      }
      this.samples.push(pose)
      const progress = Math.min(clamp((now - this.began) / 2000, 0, 1), this.samples.length / 8)
      if (progress < 1) return { progress, offset: null, calibratedNow: false }
      this.zero = {
        yaw: Math.atan2(this.samples.reduce((s, p) => s + Math.sin(p.yaw), 0), this.samples.reduce((s, p) => s + Math.cos(p.yaw), 0)),
        pitch: this.samples.reduce((s, p) => s + p.pitch, 0) / this.samples.length,
      }
      this.samples = []
      return { progress: 1, offset: { yaw: 0, pitch: 0 }, calibratedNow: true }
    }
    const zone = this.deadZoneDegrees * Math.PI / 180
    // Turning the user's head right moves the normal toward camera-left.
    const target = {
      yaw: clamp(-deadZone(angleDelta(pose.yaw, this.zero.yaw), zone) * this.sensitivity, -Math.PI * .8, Math.PI * .8),
      pitch: clamp(deadZone(pose.pitch - this.zero.pitch, zone) * this.sensitivity, -1.3, 1.3),
    }
    const alpha = 1 - Math.exp(-elapsed / Math.max(1, this.smoothingMs))
    this.filtered.yaw += alpha * (target.yaw - this.filtered.yaw)
    this.filtered.pitch += alpha * (target.pitch - this.filtered.pitch)
    return { progress: 1, offset: { ...this.filtered }, calibratedNow: false }
  }
}
