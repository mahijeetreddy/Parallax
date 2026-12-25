# Parallax

A head-tracked 3D world explorer. Pick a real place, look around by turning your head, and walk with gestures. **Currently at Phase 0: setup.** World rendering and webcam controls are not implemented yet.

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
Copy-Item .env.example .env.local
npm run dev
```

Open http://localhost:5173. The setup screen checks Go through Vite's proxy. The API is also at http://localhost:8080/health. Set `PORT` in the server process environment to override its port; update the Vite proxy to match.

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

All terrain and tileset setup lives in `web/src/config/tiles.ts`. Its `createWorldSource()` returns terrain and buildings. A future Google Photorealistic 3D Tiles switch belongs there and requires approval before enabling billing. Keep Cesium attribution visible when adding the viewer.

## Checks

```powershell
cd web
npm run build
cd ../server
go test ./...
go vet ./...
```

Cesium static assets are served and copied by Vite using the [official integration approach](https://cesium.com/blog/2024/02/13/configuring-vite-or-webpack-for-cesiumjs/).

See [phase progress](docs/progress.md). Deployment, demo recording and LinkedIn posting have not been performed.
