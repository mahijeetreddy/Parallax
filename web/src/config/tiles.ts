import { Ion, createOsmBuildingsAsync, createWorldTerrainAsync, TileMapServiceImageryProvider, buildModuleUrl } from 'cesium'

// All provider-specific setup belongs here, including a future Google switch.
// Bundled Natural Earth imagery needs no additional service or paid imagery token.
export function createOverviewImagery() {
  return TileMapServiceImageryProvider.fromUrl(buildModuleUrl('Assets/Textures/NaturalEarthII'))
}

export async function createWorldSource() {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()
  if (!token) throw new Error('Set VITE_CESIUM_ION_TOKEN in web/.env.local, then restart Vite.')
  Ion.defaultAccessToken = token
  const terrainProvider = await createWorldTerrainAsync()
  const tileset = await createOsmBuildingsAsync()
  return { terrainProvider, tileset }
}
