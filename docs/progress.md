# Build progress

Follow one phase at a time and verify its acceptance gate before proceeding.

- Phase 0: TypeScript/Vite scaffold, Cesium and MediaPipe dependencies, provider configuration boundary, Go health endpoint, environment examples, setup screen.
- Phase 1: Pending Cesium account/token. Render globe, pick coordinates, land about 2 metres above terrain; verify real tiles in a browser.
- Phase 2: Face landmarks, two-second calibration, head yaw/pitch, dead zone, smoothing, sensitivity. Verify with a webcam.
- Phase 3: Held open-palm walking, fist stop, pointing steer; terrain following; WASD/mouse fallback. Verify with a webcam. Shoulder leaning needs a pose model beyond the planned face/hand models.
- Phase 4: Featured places, visits, position WebSocket, geography challenge, SQLite scores, validation and rate limiting.
- Phase 5: Onboarding, detection indicators, loading states, starting places, permission/low-light handling.
- Phase 6: Check current hosting availability and pricing before deployment. Prepare README, demo instructions and LinkedIn draft. Account setup and a real webcam recording need the user.

No paid services are enabled. Do not assume hosting free tiers remain available; check at deployment time.

## Phase 0 verification

- `npm run build`: passed, including TypeScript and Cesium static asset copy.
- `go test ./...` and `go vet ./...`: passed.
- Running frontend: HTTP 200; direct and Vite-proxied `/health`: returned `status: ok`.
- `web/.env.local`: confirmed ignored by Git.
- Visual browser verification remains pending because the browser access host was unavailable.
- Private GitHub repository: https://github.com/mahijeetreddy/Parallax
- Remaining setup dependency: user-created Cesium ion account and browser token. Token template exists in `web/.env.local`.
