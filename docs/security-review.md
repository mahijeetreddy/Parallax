# Security review — December 28, 2026

This is a repository and dependency review, not a penetration test or a guarantee that the app is vulnerability-free.

## Scope and findings

- Gitleaks 8.30.1 scanned all 15 existing commits across local Git refs: no leaks detected. An additional exact-match check compared the configured local secret value against 159 historical Git blobs: no matches. Secret values were not printed or included in reports.
- Only environment examples are tracked. Local environment files, SQLite databases, dependencies and generated builds are ignored. Private-key/certificate and additional SQLite filename patterns are now ignored too.
- `npm audit` reported zero known vulnerabilities across the dependency tree, including development dependencies.
- `govulncheck` 1.11.0 initially reported eight reachable standard-library advisories with Go 1.27.1: GO-2026-7052, GO-2026-7038, GO-2026-6859, GO-2026-6617, GO-2026-6613, GO-2026-6612, GO-2026-6611 and GO-2026-6603. Reachability is a static-analysis result, not proof that every issue is exploitable in this deployment. The module now requires patched Go 1.27.5. Existing binaries must be rebuilt and restarted to receive standard-library fixes.

## Code hardening

Final validation confirmed December 29: `govulncheck` with Go 1.27.5 reported **No vulnerabilities found**. The current-file Gitleaks scan also found no leaks. Backend tests and `go vet` passed, as did all 52 frontend tests and the production build. The existing Cesium bundle-size warning remains. These results describe the checked versions and advisory database at review time.

- The backend binds to `127.0.0.1` by default. Network exposure now requires an explicit `HOST` setting.
- Browser requests with a foreign Origin or cross-site Fetch Metadata cannot perform writes, including anonymous session creation. Non-browser clients still use bearer authentication for protected operations. The proxy must preserve Host.
- The 64-WebSocket capacity limit now covers unauthenticated connections before upgrade, not only authenticated sessions. Failed upgrades release their reserved slot.
- All API responses, including errors, receive `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- Existing protections reviewed: parameterized SQL, session ownership checks, request/message size limits, deadlines, rate limits, WebSocket origin checks and text rendering of journal names and scores.
- Added regression tests for bind defaults, cross-origin writes and pre-authentication socket capacity.

## Continuing checks

The `Security and correctness` workflow scans Git history, runs npm audit and govulncheck, and tests/builds the project on pushes and pull requests. Actions are pinned to commit hashes, permissions are read-only, checkout credentials are not persisted, and checks do not need production tokens. GitHub Dependabot vulnerability alerts were enabled and verified on December 29.

## Remaining limits

- Every `VITE_*` value is public in the browser build. The Cesium ion token must be scoped to required read-only assets and restricted to intended URLs. Account-side permissions and usage limits were not changed or verified in this review.
- Session tokens live in browser localStorage and the SQLite database. XSS or access to those stores can expose visits; keep database backups private. Expired records currently have no automatic deletion policy.
- Public deployment still needs HTTPS, deployment-specific security headers/CSP, proxy configuration, storage monitoring and retention. Direct-peer rate limits may be shared by all users behind a reverse proxy.
- GitHub-hosted security features may depend on account/repository entitlement. Local scans do not establish that GitHub secret scanning or push protection is enabled.
- A secret scanner can miss arbitrary passwords and unknown formats. A real credential disclosed outside Git must be rotated separately; repository cleanup does not revoke it.

References: [Go vulnerability management](https://go.dev/doc/security/vuln/), [Go JSON advisory and patched version](https://pkg.go.dev/vuln/GO-2026-7038), [Gitleaks](https://github.com/gitleaks/gitleaks).
