import { Ion, createOsmBuildingsAsync, createWorldTerrainAsync, createWorldImageryAsync, IonWorldImageryStyle, TileMapServiceImageryProvider, buildModuleUrl } from 'cesium'

// All provider-specific setup belongs here, including a future Google switch.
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
