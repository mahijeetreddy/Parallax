# Parallax

A head-tracked 3D world explorer. **Phase 1 is implemented; visual acceptance is pending.** Explore a globe, pick a location, and fly to eye level. Head tracking and gesture walking arrive in later phases.

## Run locally

Requirements: Node.js 22.12+ (or a newer supported release), npm, and Go 1.22+.

In one terminal:

```powershell
cd server
go run .
```

In another:

```powershell
cd web
npm ci
# Only on first setup; preserve your existing token:
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

Open http://localhost:5173. The world explorer works independently of Go for now. The API is at http://localhost:8080/health and is proxied by Vite. Set `PORT` in the server process environment to override its port; update the Vite proxy to match.

Create a free [Cesium ion account](https://ion.cesium.com/) and a browser token with read access to World Terrain and Cesium OSM Buildings. Put it in `web/.env.local` as `VITE_CESIUM_ION_TOKEN=your_token`, then restart Vite. Never commit environment files. Vite variables are visible in the browser: use a scoped browser token with allowed URL restrictions, never an administrative credential.

## Target architecture

```mermaid
flowchart LR
  Webcam --> Vision[Browser: MediaPipe face and hand landmarks]
  Vision --> Camera[Camera and gesture controls]
  Camera --> Cesium[CesiumJS world]
  Tiles[config/tiles.ts] --> Cesium
  Browser -->|REST and WebSocket JSON only| Go[Go API]
  Go --> SQLite
```

Webcam frames stay in the browser. Go will manage featured places, visits, challenges and scores; SQLite and WebSockets arrive in Phase 4.

All imagery, terrain and tileset setup lives in `web/src/config/tiles.ts`. Its `createWorldSource()` returns terrain and buildings; `createOverviewImagery()` supplies bundled Natural Earth imagery without a separate service. A future Google Photorealistic 3D Tiles switch belongs there and requires approval before enabling billing. Cesium's attribution remains visible.

## Explore

- Drag the globe to orbit, scroll to zoom, then click terrain to land.
- Alternatively choose a starting place or enter latitude and longitude.
- Landing samples the most detailed available terrain and flies to 2 metres above it, looking at the horizon. Failed sampling displays an error rather than guessing altitude.
- At eye level, drag to look around. Use **Back to globe** to choose another location; this also cancels an in-progress landing.

This is terrain plus OSM building geometry, not street-level photography. Natural Earth imagery is low resolution at street level. Arbitrary coordinates can fall inside buildings or over water; building collision avoidance is not implemented. Walking is planned for Phase 3.

See the [Phase 1 acceptance checklist](docs/phase-1-checklist.md) for browser verification.

## Checks

```powershell
cd web
npm run build
node scripts/check-assets.mjs
node scripts/check-assets.mjs http://localhost:5173
node --test --test-isolation=none scripts/timeout.test.mjs
cd ../server
go test ./...
go vet ./...
```

Cesium static assets are served and copied by Vite using the [official integration approach](https://cesium.com/blog/2024/02/13/configuring-vite-or-webpack-for-cesiumjs/).

The asset checks compare response bytes against the installed Cesium files. Checking only HTTP 200 is insufficient because Vite can return the HTML app for a missing asset. The copy plugin's `stripBase: 4` keeps the public layout at `/cesium/Assets`, `/cesium/Workers`, etc.

See [phase progress](docs/progress.md). Deployment, demo recording and LinkedIn posting have not been performed.
