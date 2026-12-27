import { Ion, createGooglePhotorealistic3DTileset, createOsmBuildingsAsync, createWorldTerrainAsync, createWorldImageryAsync, IonWorldImageryStyle, TileMapServiceImageryProvider, buildModuleUrl } from 'cesium'
import { sceneryMode } from './scenery'

export const scenery = sceneryMode(import.meta.env.VITE_SCENERY)

// Keep provider setup independent of navigation and UI.
// Bundled Natural Earth is only the overview/failure fallback, not street imagery.
export function createOverviewImagery() {
  return TileMapServiceImageryProvider.fromUrl(buildModuleUrl('Assets/Textures/NaturalEarthII'))
}

function configureIon() {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()
  if (!token) throw new Error('Set VITE_CESIUM_ION_TOKEN in web/.env.local, then restart Vite.')
  Ion.defaultAccessToken = token
}

export function createGroundImagery() {
  configureIon()
  return createWorldImageryAsync({ style: IonWorldImageryStyle.AERIAL })
}

export async function createWorldSource() {
  configureIon()
  if (scenery === 'photorealistic') {
    // Uses Cesium ion entitlement, not a separate Google API key. The app has
    // no geocoder; no third-party geocoding service is used with these tiles.
    const tileset = await createGooglePhotorealistic3DTileset({ onlyUsingWithGoogleGeocoder: true }, {
      cacheBytes: 384 * 1024 * 1024,
      maximumCacheOverflowBytes: 128 * 1024 * 1024,
      showCreditsOnScreen: true,
    })
    return { terrainProvider: undefined, tileset }
  }
  const terrain = createWorldTerrainAsync()
  const buildings = createOsmBuildingsAsync()
  try {
    const [terrainProvider, tileset] = await Promise.all([terrain, buildings])
    return { terrainProvider, tileset }
  } catch (error) {
    // A terrain failure must not leave a later-resolving tileset allocated.
    void buildings.then(tileset => tileset.destroy(), () => {})
    throw error
  }
}
