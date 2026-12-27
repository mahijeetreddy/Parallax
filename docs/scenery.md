# Scenery providers

Standard mode remains the default. Its aerial images cover the ground; OSM buildings have simplified shapes and colours. Increasing rendering resolution cannot add photographic facades to that dataset.

## Optional photographic mode

The implementation uses Cesium's `createGooglePhotorealistic3DTileset` through ion asset 2275207. It does not require a separate Google API key. Before enabling, confirm the ion account's Google asset entitlement, token access, permitted use and quota. No account permissions, billing or local environment settings were changed by this implementation.

After access and usage are confirmed, set `VITE_SCENERY=photorealistic` in `web/.env.local` and restart Vite (or rebuild for deployment). Set it back to `standard` to restore terrain/imagery/OSM. The app has no geocoder. Retain the on-screen Cesium and Google attribution.

Provider setup is isolated in `config/tiles.ts`; `movement/surface.ts` supplies both landing and walking heights. Photographic mode hides the globe, skips terrain and aerial imagery requests, picks the loaded 3D mesh, and samples its surface before landing. Missing coverage or unsupported depth textures produces an error instead of a guessed altitude. No silent provider fallback is used.

The tileset cache targets 384 MiB with 128 MiB overflow. These are tile cache settings, not a cap on total browser/GPU memory. Loaded mesh height queries run at most 10 times per second and reuse a result for at most 100 ms within 25 cm. Terrain bias correction is disabled for meshes. Walking is still an approximate surface follower, not collision-safe navigation: walls, roofs, trees and bridges need further live validation. A sampled top surface may be a roof rather than a street. Coverage and texture resolution vary by location.

## Validation

The production build, provider-selection and surface-adapter tests pass. Standard mode was checked in Chrome: globe startup, San Francisco landing, scenery finishing its load and opening Controls. Photographic rendering and walking have **not** been tested against the live service because that mode remains disabled. Before enabling it for users, check entitlement errors, several covered/uncovered destinations, rapid landing cancellation, walking across tile boundaries, memory use, attribution and camera interaction on the target device.

References: [Cesium photographic tiles tutorial](https://cesium.com/learn/cesiumjs-learn/cesiumjs-photorealistic-3d-tiles), and the installed Cesium implementation in `@cesium/engine/Source/Scene/createGooglePhotorealistic3DTileset.js`.
