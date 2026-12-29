# Phase 4 backend

Run `go run .` from `server` (Go 1.27.5+). The server opens `parallax.db`, enables WAL, creates its tables and listens on 127.0.0.1:8080 by default. Set `HOST` explicitly for a container or reverse-proxy deployment. `HOST`, `PORT` and `DB_PATH` are process environment variables. Environment files are not auto-loaded. Back up the SQLite database together with its WAL using SQLite's backup facilities before deployment.

The Vite app proxies `/api`, `/health` and `/ws`. Production hosting should route those paths to Go under the same origin; arbitrary cross-origin access is not enabled.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/api/places` | Featured places |
| POST | `/api/sessions` | Create anonymous session; returns token |
| GET | `/api/session` | Check token validity |
| GET | `/api/visits` | Latest 50 visits in this session |
| POST | `/api/visits` | Begin visit with `name`, `lon`, `lat` |
| POST | `/api/visits/{id}/finish` | End own visit; idempotent |
| POST | `/api/challenges` | Choose mystery location; returns ID and rendering coordinates |
| POST | `/api/challenges/{id}/guess` | Submit `lon`, `lat`, `player`; returns score, distance and answer |
| GET | `/api/leaderboard` | Best 10 completed rounds |
| GET/upgrade | `/ws` | Position stream |

Protected REST requests send `Authorization: Bearer <token>`. Tokens expire after 30 days and are stored in browser localStorage and the local database. There are no user accounts or recovery across browsers. Clearing local storage loses access to that session's visits.

WebSockets accept only same-origin browser requests. The first message must be `{ "type": "auth", "token": "..." }` within five seconds. The server replies `{ "type": "ready" }`. Send `{ "type": "position", "visitId": "...", "lon": 0, "lat": 0 }` about once per second, or `{ "type": "ping" }` when idle. Token data is not put in URLs. The browser uses a 1.1-second interval and reconnects after disconnection.

Visit distance is calculated server-side from accepted positions. Duration counts observed intervals, capped at five seconds after a gap; it is not a stopwatch for disconnected time. Position updates faster than 750 ms and jumps beyond a generous 10 m/s plus 5 m allowance are rejected. These are consistency checks, not anti-cheat protection. Visit coordinates track the last accepted position, so selecting a saved visit returns there.

Challenges expire after 30 minutes and accept one guess. The server computes great-circle distance and `round(5000 * exp(-distanceMetres / 1500000))`. Scores and answers persist in SQLite; duplicate guesses return 409 without another leaderboard entry. Player names are limited to 32 Unicode code points and visit names to 80, and rendered as text. The browser unlocks a new round when the server reports an expired, missing or already-answered challenge.

## Limits

- HTTP: 180 requests/minute/IP; new sessions: 20/hour/IP; challenges: 10/hour/session.
- WebSockets: 64 total, one per session, 90 messages/minute/session, 2 KB messages and 45-second idle deadline.
- JSON request bodies: 4 KB, unknown fields rejected; missing/out-of-range coordinates rejected.
- IP limits use the direct peer address; forwarded headers are not trusted. Behind a proxy the limits can be shared by users. Production proxy trust configuration and monitoring remain deployment work.
- Sessions and data currently have no automated retention cleanup. Public deployment needs a retention policy and storage monitoring.
- Coordinates necessarily reach the browser to render the world. They are hidden in the normal challenge UI, but developer tools can reveal them. This is a casual demo, not a competitive anti-cheat system.
- No video, face landmarks or hand landmarks are sent to Go. Only selected places, position updates, guesses and visit statistics are sent.

## Verification

`go test ./...` covers session isolation, validation, authenticated WebSocket positions, cross-origin rejection, scoring/replay prevention, leaderboard entries and SQLite reopening. `go vet ./...` checks the server. From `web`, `node scripts/check-backend.mjs` checks the live Vite proxy and creates an isolated test session/visit (no leaderboard score).
