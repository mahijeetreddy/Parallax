// Small walking steps on a spherical approximation; coordinates are radians.
export function walkingStep(longitude: number, latitude: number, heading: number, forward: number, strafe: number, seconds: number, speed = 1.4) {
  const scale = Math.max(1, Math.hypot(forward, strafe))
  const distance = speed * Math.min(.05, Math.max(0, seconds))
  const north = (Math.cos(heading) * forward - Math.sin(heading) * strafe) / scale * distance
  const east = (Math.sin(heading) * forward + Math.cos(heading) * strafe) / scale * distance
  const lat = Math.max(-Math.PI / 2 + 1e-6, Math.min(Math.PI / 2 - 1e-6, latitude + north / 6378137))
  const lon = longitude + east / (6378137 * Math.max(.001, Math.cos(latitude)))
  return { longitude: Math.atan2(Math.sin(lon), Math.cos(lon)), latitude: lat, distance: Math.hypot(north, east) }
}
