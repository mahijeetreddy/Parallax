# Build progress

Follow one phase at a time and verify its acceptance gate before proceeding.

- Phase 0: TypeScript/Vite scaffold, Cesium and MediaPipe dependencies, provider configuration boundary, Go health endpoint, environment examples, setup screen.
- Phase 1: Implemented globe, coordinate/map picking, featured locations, sampled terrain landing, drag-to-look and return to globe. Build and asset access verified; browser acceptance remains pending.
- Phase 2: Implemented Face Landmarker, continuous two-second calibration, head yaw/pitch, dead zone, time-based smoothing, sensitivity and webcam lifecycle handling. Real-webcam acceptance pending.
- Phase 3: Implemented open-palm walking, fist stop, pointing steer, terrain following and WASD/mouse fallback. Build and 22 automated tests pass; live webcam acceptance is pending.
- Phase 4: Implemented featured places, saved visits, authenticated position WebSocket, geography challenges, SQLite leaderboard, validation and rate limiting. Backend tests and live proxy checks pass; browser acceptance remains pending.
- Phase 5: Implemented first-visit guide, face/hand indicators, scenery-loading feedback, responsive layouts and camera recovery guidance. Build, 23 tests and asset checks pass; browser/webcam acceptance remains pending.
- Phase 6: Check current hosting availability and pricing before deployment. Prepare README, demo instructions and LinkedIn draft. Account setup and a real webcam recording need the user.

No paid services are enabled. Do not assume hosting free tiers remain available; check at deployment time.

## Phase 0 verification

- `npm run build`: passed, including TypeScript and Cesium static asset copy.
- `go test ./...` and `go vet ./...`: passed.
- Running frontend: HTTP 200; direct and Vite-proxied `/health`: returned `status: ok`.
- `web/.env.local`: confirmed ignored by Git.
- Visual browser verification remains pending because the browser access host was unavailable.
- Private GitHub repository: https://github.com/mahijeetreddy/Parallax
- Cesium browser token is now configured in ignored `web/.env.local`; both required assets were verified accessible.

## Phase 1 verification

- `npm run build`: passed, including TypeScript and 342 copied Cesium asset items.
- Authenticated endpoint checks: World Terrain (asset 1) and OSM Buildings (asset 96188) both accessible.
- Running frontend returned HTTP 200.
- Build reports a large Cesium JavaScript bundle (about 1.12 MB compressed); performance has not been measured in a browser.
- Browser access host remains unavailable. The user requested proceeding to Phase 2 after the rendering fix; full Phase 1 manual verification was not independently observed.

## Phase 1 image-decoding fix

- User reported rendering stopping with an image decode error and landing stuck loading.
- Reproduced at the HTTP layer: texture URLs returned `text/html` (the SPA fallback). Static-copy v4 preserved `node_modules/cesium/Build/Cesium` in output paths.
- Corrected the copy target with `rename.stripBase: 4`. Verified representative terrain imagery, skybox, moon texture and worker bytes against originals in both production output and the running dev server.
- Added a terrain timeout, flight watchdog, and render-error UI that invalidates pending landings and offers reload.
- Added asset regression checks and timeout tests. Visual landing verification still requires a browser.

## Phase 2 verification

- Production build and TypeScript checks pass.
- Pose tests cover matrix extraction, angle wrapping, calibration timing, interruptions, movement, dead zone, smoothing and recalibration.
- Tracker lifecycle tests cover permission denial and stopping a late-granted camera stream.
- Served MediaPipe WASM/loader and face-model bytes match local originals; Cesium asset checks still pass.
- A real webcam test remains necessary for direction, responsiveness, lighting, CPU performance and camera-permission UI. Phase 3 is not started.

## Phase 2 loading recovery

- User reported non-stop head-tracking loading; exact failing startup stage could not be observed because browser access is unavailable.
- Moved model initialization and inference off the rendering/UI thread into a module worker. Main-thread deadlines can now terminate stalled WASM work; startup stages and errors are visible.
- Correctly selected the MediaPipe ES module WASM loader for the module worker, and checked its served bytes plus the face model.
- Relaxed calibration's frame-gap threshold and minimum sample count so 3â€“4 FPS detection can complete calibration. Face loss still resets incomplete calibration.
- Regression tests cover hung workers, worker errors, cancellation, stage reporting, frame results and slow-device calibration. Real-webcam verification remains pending.

## Phase 3 implementation

- Added one-hand open-palm walking, fist stop, index-finger steering, 300 ms hold filtering and 600 ms stale-result expiry. Gestures are gated on successful head calibration and face detection.
- Added WASD, arrow-key turning, Space/Stop, diagonal speed normalization, keyboard focus handling and blur/tab cleanup.
- Added per-frame cached terrain following and at-most-once-per-second detailed refinement; unknown ground blocks translation.
- The user requested Phase 3 after the startup recovery update; the agent has not independently observed successful live head tracking.
- Build, gesture/motion/lifecycle tests and local asset checks pass. Live street walking and webcam responsiveness remain pending; Phase 4 has not started.


## Phase 4 implementation

- Added SQLite storage, anonymous 30-day sessions, featured places, visits, authenticated position WebSockets, one-guess geography challenges and persistent leaderboard scores.
- Added request/body/coordinate validation, ownership checks, per-IP/session rate limits, WebSocket origin checks, message/deadline/connection limits, and position jump rejection.
- Added the Visits & challenges journal, automatic visit saving, saved-visit navigation, backend reconnect state, mystery-location navigation and globe-based guessing. World exploration remains available offline.
- Go tests and vet pass. Tests exercise persistence, ownership, validation, scoring, replay rejection, authenticated position streaming and cross-origin rejection.
- Live Vite proxy check passed for health, featured places, session creation, WebSocket authentication and saved visits. No webcam frames are sent.
- Full browser interaction and real-webcam acceptance remain pending. Phase 5 has not started.

## Phase 5 implementation

- Added a first-visit controls guide, remembered locally and reopenable with How to explore. Opening it stops tracking and movement; keyboard events inside dialogs keep their native behavior.
- Added text-and-colour indicators for face calibration/readiness and hand detection, plus actionable lighting and camera-permission guidance. Camera startup remains an explicit action after landing and runs the existing two-second calibration.
- Added scenery streaming feedback, with a nonblocking slow-load message after 12 seconds; errors can be dismissed. Featured destinations remain available from the backend or bundled fallback.
- Adapted guide and loading layouts for smaller screens. Production build, 23 automated tests, and both production/live asset byte checks pass.
- Browser layout, actual camera calibration and low-light recovery still require manual validation. Phase 6 has not started.

## Vision factory startup fix

- User reported `ModuleFactory not set`. The installed MediaPipe 1.5.0 runtime clears the global factory during task initialization; ES module caching prevents the hand task's subsequent import from restoring it.
- Explicitly import the local module loader and restore its default factory before each sequential face/hand task initialization. Each task still creates its own runtime in the background worker.
- Regression test uses the installed loader to reproduce the consumed-global/cached-import sequence and verify restoration. Production build, six targeted tracking tests and live asset checks pass. Actual webcam startup remains to be confirmed on the user's device.

## Scenery detail correction

- User confirmed tracking works, but reported missing/cartoonish scenery. Code inspection found the bundled low-resolution Natural Earth overview was the only imagery layer, including at ground level.
- Added Cesium ion aerial imagery through the existing provider config. The existing token authorizes asset 2. Overview imagery stays beneath it as a fallback, including if its asynchronous load completes later; aerial failures now show an explicit message.
- Build passes. OSM geometry remains simplified and is not photorealistic. No Google tiles, billing changes or paid services were enabled. Browser visual verification remains pending.

## Reliability audit

- User confirmed camera tracking works, then requested a broad bug/improvement pass.
- Fixed startup deadlines and late-resource cleanup, challenge and journal response races, socket reconnect state, expired-round recovery, control focus, background vision commands, idle terrain requests and Unicode name limits.
- Added persistent tracking preferences and `npm test`; updated setup documentation. See [audit findings and remaining checks](reliability-audit.md).
- 37 frontend tests, nine Go tests, Go vet, production build, both asset checks and the live backend proxy check pass. The local Go server was restarted with these changes. Visual/device checks remain pending.

## Interface and accessibility pass

- Added a unified toolbar, collapsible drawers, contextual optional camera setup, persistent ground controls and a more legible responsive theme using Lucide icons.
- Added axe-core DOM checks, keyboard/focus tests and theme contrast checks. All 42 frontend tests and the production build pass.
- Reduced-motion preferences now skip globe flights. Updated instructions to match the toolbar.
- Visual/device acceptance remains pending because the inspection helper could not start. See [UI improvements and remaining checks](ui-improvements.md).

## Performance pass

- Removed clock-driven idle redraws, stationary terrain work and repeated UI updates; bounded large-screen rendering with a selectable full-detail override.
- Added inference pacing and stale-pose rejection, skipped unusable hand inference, and parallelized terrain/building initialization.
- 47 frontend tests, production build and production/live asset checks pass. Actual browser FPS improvement has not been measured. See [findings and tradeoffs](performance.md).

## Measured idle-update follow-up

- Chrome's Bottom-up trace identified the Cesium update callback as the largest idle scripting cost. Added a 10 Hz idle/60 Hz active update cadence with immediate input wake-up and streaming/tracking safeguards.
- Two developer-session traces showed 89.1 → 52.7 ms of scripting per elapsed second. This is a single-pair idle scripting result, not measured movement FPS or GPU utilization.
- Ground landing and camera startup succeeded; no face was present for calibrated tracking. Camera was stopped after testing. All 48 frontend tests and the production build pass. Measurement conditions and remaining gaps are recorded in [performance notes](performance.md).

