# Security

Parallax is an experimental, locally run explorer. Security checks do not make it a hardened public service.

## Reporting an issue

Use the repository's private security reporting option if available. Otherwise contact the maintainer privately through the GitHub profile. Do not put credentials, session tokens, private locations or exploit details in a public issue.

## Credentials and data

- Never commit `.env.local`, private keys, database files or builds containing credentials.
- `VITE_*` values are embedded in browser code. The Cesium ion token must be a narrowly scoped browser token with allowed-URL restrictions; it cannot be kept secret by a frontend build.
- Anonymous journal session tokens grant access to that session's visits. Treat browser storage and the SQLite database as sensitive. Do not log Authorization headers or WebSocket authentication payloads.
- If a real credential is exposed, revoke or rotate it at its issuer. Removing it from the latest commit does not invalidate it or remove it from Git history.

## Deployment

Use Go 1.27.5 or a newer patched release. The API binds to localhost by default; exposing it requires an explicit `HOST` setting. Serve the app and API under one HTTPS origin, preserve the browser Host through the reverse proxy, and keep `/ws` origin checks enabled. Set edge request/connection limits, storage monitoring, a data retention policy and a restrictive deployment-specific Content Security Policy before public hosting.

Read [the dated security review](docs/security-review.md) for scan scope, findings and remaining limits. GitHub Actions runs secret scanning, dependency audits and tests on pushes and pull requests. No production credentials are required for those checks.
