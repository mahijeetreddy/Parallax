import { Cartesian3, Cartographic, sampleTerrainMostDetailed } from 'cesium'
import type { Viewer } from 'cesium'

export interface GroundSurface {
  refineLoadedHeight: boolean
  height(point: Cartographic): number | undefined
  sample(point: Cartographic): Promise<Cartographic>
}

export function terrainSurface(world: Viewer): GroundSurface {
  return {
    refineLoadedHeight: true,
    height: point => world.scene.globe.getHeight(point),
    sample: async point => (await sampleTerrainMostDetailed(world.terrainProvider, [Cartographic.clone(point)], true))[0],
  }
}

// Photogrammetry supplies its own ground/building surface. Never substitute
// ellipsoid height or the unrelated World Terrain when sampling fails.
export function meshSurface(world: Viewer, now = () => performance.now()): GroundSurface {
  let previous: Cartographic | undefined
  let height: number | undefined
  let sampledAt = -Infinity
  return {
    refineLoadedHeight: false,
    height: point => {
      if (!world.scene.sampleHeightSupported) return undefined
      // Depth sampling can force a GPU readback. Bound it to 10 Hz, and reuse
      // only within 25 cm; larger jumps wait for another measured surface.
      if (now() - sampledAt < 100) {
        const distance = previous ? Cartesian3.distance(
          Cartesian3.fromRadians(point.longitude, point.latitude),
          Cartesian3.fromRadians(previous.longitude, previous.latitude),
        ) : Infinity
        return distance <= .25 ? height : undefined
      }
      sampledAt = now()
      previous = Cartographic.clone(point)
      const measured = world.scene.sampleHeight(point)
      height = Number.isFinite(measured) ? measured : undefined
      return height
    },
    sample: async point => {
      if (!world.scene.sampleHeightSupported) throw new Error('3D surface sampling requires depth texture support.')
      const [sample] = await world.scene.sampleHeightMostDetailed([Cartographic.clone(point)])
      if (!sample || !Number.isFinite(sample.height)) throw new Error('No photorealistic surface at this location.')
      return sample
    },
  }
}
