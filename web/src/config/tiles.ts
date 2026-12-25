import { Ion, createOsmBuildingsAsync, createWorldTerrainAsync } from 'cesium'

// All provider-specific setup belongs here, including a future Google switch.
export async function createWorldSource() {
  const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim()
  if (!token) throw new Error('Set VITE_CESIUM_ION_TOKEN in web/.env.local first.')
  Ion.defaultAccessToken = token
  const [terrainProvider, tileset] = await Promise.all([
    createWorldTerrainAsync(), createOsmBuildingsAsync(),
  ])
  return { terrainProvider, tileset }
}
