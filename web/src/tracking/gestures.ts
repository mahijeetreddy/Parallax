export type Gesture = 'none' | 'unknown' | 'walk' | 'stop' | 'left' | 'right'
type Landmark = { x: number; y: number; z: number }
const distance = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

export function classifyHand(points: Landmark[] | undefined): Gesture {
  if (!points || points.length !== 21 || points.some(p => ![p.x, p.y, p.z].every(Number.isFinite))) return 'none'
  const wrist = points[0]
  const palm = distance(wrist, points[9])
  if (palm < .035) return 'unknown' // Too far away for a reliable command.
  const extended = [5, 9, 13, 17].map(base => {
    const mcp = points[base], pip = points[base + 1], tip = points[base + 3]
    return distance(tip, wrist) > distance(pip, wrist) + palm * .15 && distance(tip, mcp) > palm * .65
  })
  const folded = [5, 9, 13, 17].map(base => distance(points[base + 3], wrist) < distance(points[base + 1], wrist) + palm * .05)
  if (folded.every(Boolean)) return 'stop'
  if (extended.every(Boolean)) return 'walk'
  if (extended[0] && folded.slice(1).every(Boolean)) {
    const dx = points[8].x - points[5].x
    const dy = points[8].y - points[5].y
    // Camera input is unmirrored; user's right points toward image-left.
    if (Math.abs(dx) > palm * .6 && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'right' : 'left'
  }
  return 'unknown'
}

export class GestureGate {
  private candidate: Gesture = 'none'
  private since = 0
  private lastSeen = 0
  private held: Gesture = 'none'
  private releaseRequired = false

  reset(requireRelease = false) {
    this.candidate = this.held = 'none'
    this.lastSeen = 0
    this.releaseRequired = requireRelease
  }
  update(gesture: Gesture, now: number) {
    if (this.releaseRequired) {
      if (gesture === 'none' || gesture === 'unknown' || gesture === 'stop') this.releaseRequired = false
      else return
    }
    if (gesture !== this.candidate || now - this.lastSeen > 600) {
      this.candidate = gesture
      this.since = now
      this.held = 'none'
    }
    this.lastSeen = now
    // Stop and loss of tracking take effect immediately; motion needs a hold.
    if (gesture === 'stop' || gesture === 'none' || gesture === 'unknown' || now - this.since >= 300) this.held = gesture
  }
  current(now: number): Gesture {
    if (now - this.lastSeen > 600) return 'none'
    return this.held
  }
}
