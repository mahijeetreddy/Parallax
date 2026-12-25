# Reliability audit — 2026-12-25

Reviewed world loading, terrain movement, camera lifecycle, journal requests, challenge state, WebSocket reconnects, API validation and existing tests. This is a code and automated-test audit, not a claim that every browser/device issue has been found.

## Fixed

| Finding | Change |
| --- | --- |
| World initialization could wait indefinitely | 30-second startup deadline, retry guard, and disposal of late tilesets |
| Expired or answered challenges left guess mode active | HTTP status-aware recovery unlocks a new round |
| Late guess responses could overwrite the exit screen | Challenge revisions invalidate outdated responses |
| A leaderboard refresh failure hid a successfully saved score | Preserve the score and report refresh failure separately |
| Older journal requests could replace newer visit data | Only the latest refresh can update lists |
| Callbacks from old sockets could corrupt connection state | Detach callbacks and check socket identity |
| Manual reconnect opened duplicate session sockets | Reuse an authenticated open connection |
| A saved-data error incorrectly marked the session offline | Separate journal refresh errors from connection errors |
| Pending challenge creation could update a disposed app | Invalidate pending work during disposal |
| Expired sessions retained active visit/challenge references | Clear those references when replacing credentials |
| Space/arrow shortcuts overrode focused buttons and links | Keep native control behavior and clear movement on focus |
| Gesture commands could resume after window focus was lost | Pause inference/commands while unfocused and reject in-flight results after focus loss |
| Standing still repeatedly queried detailed terrain | Reuse landing height; refine after moving at least one metre or when ground is unavailable |
| Non-English names were rejected by byte-based limits | Count Unicode code points on the server |

Also added browser-persisted tracking preferences, an accessible journal name, deduplicated repeated face/hand status text, and a single `npm test` command. Updated stale setup and imagery documentation.

## Verification

- 37 frontend tests pass, including mocked journal/network races, real Cesium movement calculations and the installed MediaPipe module loader.
- Production TypeScript/Vite build passes.
- Nine Go tests and `go vet ./...` pass, including Unicode length limits and expired challenges.
- Production and dev-server Cesium/MediaPipe asset byte checks pass.
- Restarted the local Go server; live Vite-proxy check passes for health, places, session creation, authenticated WebSocket and saved visits.

## Remaining limitations and release checks

- The user confirmed tracking startup works. Real-device calibration, gesture responsiveness, focus switching and camera permission prompts still need manual testing after these changes.
- Browser visual testing remains unavailable in the agent environment. Check narrow/short screens, keyboard focus, attribution visibility and dialog scrolling on the target device.
- Terrain walking has no building collision, stairs/bridges navigation or water detection. Arbitrary coordinates can land inside geometry; this needs a separate navigation feature.
- Aerial imagery and OSM buildings are not photorealistic 3D scenery. Google tiles remain disabled.
- The Cesium bundle is approximately 1.13 MB compressed. The build warns about size; actual startup/GPU performance has not been profiled on the user's device.
- Before public deployment, configure trusted proxy limits, storage retention/monitoring and current hosting/account quotas. Existing data was preserved; no retention cleanup or paid service was enabled.
