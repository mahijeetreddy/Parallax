# Parallax

A head-tracked 3D world explorer. **Phases 1–5 are implemented; the user has confirmed camera tracking works. Broader device and visual acceptance remains pending.** Explore a globe, land at eye level, look around with your head, and walk with hand gestures or WASD.

## Run locally

Requirements: Node.js 22.12+ (or a newer supported release), npm, and Go 1.26+.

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

Open http://localhost:5173. The world explorer still works without Go; saved visits, live updates and challenges require it. The API is at http://localhost:8080/health and is proxied by Vite. Set `PORT` in the server process environment to override its port; update the Vite proxy to match.

Create a [Cesium ion account](https://ion.cesium.com/) and a browser token with read access to World Terrain (asset 1), aerial imagery (asset 2) and Cesium OSM Buildings (asset 96188). Put it in `web/.env.local` as `VITE_CESIUM_ION_TOKEN=your_token`, then restart Vite. Never commit environment files. Vite variables are visible in the browser: use a scoped browser token with allowed URL restrictions, never an administrative credential.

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

Webcam frames stay in the browser. Go manages featured places, anonymous sessions, visits, challenges and scores, using SQLite and authenticated WebSockets.

All imagery, terrain and tileset setup lives in `web/src/config/tiles.ts`. Standard mode uses terrain, aerial imagery and OSM buildings; optional photographic mode uses a single Google 3D mesh through Cesium ion. Landing and walking use the matching adapter in `movement/surface.ts`. Cesium's attribution remains visible. See [scenery setup and limits](docs/scenery.md).

## Explore

- Drag the globe to orbit, scroll to zoom, then click terrain to land.
- Alternatively choose a starting place or enter latitude and longitude.
- Landing samples the most detailed available terrain and flies to 2 metres above it, looking at the horizon. Failed sampling displays an error rather than guessing altitude.
- At eye level, drag to look around. Use **Back to globe** to choose another location; this also cancels an in-progress landing.

This is aerial imagery, terrain and OSM building geometry, not street-level photography. Low-resolution Natural Earth imagery is used only as a startup/failure fallback. Arbitrary coordinates can fall inside buildings or over water; building collision avoidance is not implemented. Walking follows terrain; it does not collide with buildings or model stairs and bridges.

See the [Phase 1 acceptance checklist](docs/phase-1-checklist.md) for browser verification.

## Head tracking

After landing, click **Enable camera controls**, allow camera access, and look straight ahead while holding still for two seconds. The camera then follows head yaw and pitch. Use **Recalibrate centre** to make your current view the new centre. Sensitivity, dead zone and smoothing are adjustable under Tracking settings and remembered in this browser. Camera input pauses when another window has focus; hiding the tab releases the camera.

The preview is mirrored; inference uses the original camera image. Head tracking rotates the camera; hand gestures control walking after calibration. Mouse look is available when tracking is off. Leaving ground view, hiding the browser tab, stopping tracking or leaving the page releases the camera. Face loss freezes the view; a missing face or interrupted video restarts incomplete calibration.

MediaPipe runs locally in a background worker, with no recording, microphone access, frame uploads, or backend vision processing. The model is bundled under `web/public/models`; matching ES module WASM files are copied from the installed MediaPipe package. Camera access needs localhost or HTTPS, plus browser support for Workers, OffscreenCanvas and ImageBitmap. Frames are processed one at a time, at up to 20 FPS. Face and hand model initialization has a 60-second deadline on the UI thread, and inference has a 5-second deadline; a stuck worker is terminated so Stop and the world stay responsive. Performance and head-turn direction still need validation on your webcam/device. See the [Phase 2 checklist](docs/phase-2-checklist.md).

## Checks

```powershell
cd web
npm run build
node scripts/check-assets.mjs
node scripts/check-assets.mjs http://localhost:5173
npm test
cd ../server
go test ./...
go vet ./...
```

Cesium static assets are served and copied by Vite using the [official integration approach](https://cesium.com/blog/2024/02/13/configuring-vite-or-webpack-for-cesiumjs/).

The asset checks compare response bytes against the installed Cesium files. Checking only HTTP 200 is insufficient because Vite can return the HTML app for a missing asset. The copy plugin's `stripBase: 4` keeps the public layout at `/cesium/Assets`, `/cesium/Workers`, etc.

See [phase progress](docs/progress.md) and the [reliability audit](docs/reliability-audit.md). Deployment, demo recording and LinkedIn posting have not been performed.

For performance, the scene renders on demand and camera inference slows its capture rate when processing is expensive. **Controls → Display settings** offers Balanced (default) or Full scene detail. Balanced reduces the 3D drawing resolution on large screens while leaving interface text sharp. See the [performance findings and validation](docs/performance.md).

The toolbar groups **Places**, **Controls**, **Journal** and **Help**. Only one drawer opens at a time; Escape closes it and restores keyboard focus. After the first landing, a contextual tip offers optional camera setup or keyboard exploration. Open **Controls → Enable camera controls** to start permission setup and two-second calibration. Face and hand indicators show detection state; scenery-loading feedback remains visible while tiles arrive. **Stop walking** stays outside the drawers. Reduced-motion preferences disable globe flights. See the [UI improvement notes](docs/ui-improvements.md) and [Phase 5 checklist](docs/phase-5-checklist.md) for remaining manual checks.

Ground imagery uses Cesium ion's aerial layer (asset 2), consuming the account's imagery allowance. The bundled Natural Earth image is a low-resolution startup/failure fallback. The token must allow asset 2 as well as terrain and buildings. OSM buildings have simplified geometry and colours, not photographic facades; aerial imagery does not change that. Optional Google Photorealistic 3D Tiles integration is implemented but remains disabled pending account access and usage confirmation.


## Walking and gestures

- Hold one open palm toward the webcam for 300 ms to walk forward at 1.4 m/s. Keep it visible to continue.
- Make a fist to stop immediately when detected. Point an index finger left/right to turn in place; show the palm again to continue walking.
- Face loss, calibration and stale hand results stop gesture movement. Stop or Space requires releasing the movement gesture before it can resume.
- Without a camera: W/S moves forward/back, A/D moves sideways, arrow keys turn, and mouse dragging looks around. Keyboard movement takes priority over motion gestures; a detected fist stops both.
- Use Space or the Stop walking button to stop. Switching tabs, leaving ground view or losing window focus clears movement.
- Loaded terrain is sampled each frame; detailed heights refine it at most once per second. Walking pauses when no ground height is available. This is a terrain-following explorer, with no building collision or street navigation mesh.

The hand and face models share a local background worker and webcam stream. No video leaves the browser. On a slow device, camera controls may be less responsive; WASD remains available.

Run movement checks with `node --test --test-isolation=none scripts/movement.test.mjs scripts/walker.test.mjs`. See [Phase 3 acceptance](docs/phase-3-checklist.md).


## Visits and challenges

Open **Journal** to view your saved visits, return to one, start a mystery-location challenge, or view the leaderboard. Visits save automatically after landing when connected. Guess by choosing a point on the globe; the server calculates distance and score. The journal pauses camera controls while open.

Go stores data in `server/parallax.db` by default. Keep that file between restarts. Anonymous sessions last 30 days and belong to this browser's local storage. This is a casual geography demo: developer tools can reveal the location coordinates. See [backend endpoints and limits](docs/backend.md) and the [Phase 4 checklist](docs/phase-4-checklist.md).
