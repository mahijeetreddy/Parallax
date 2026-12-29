# Pre-publication security audit ? December 29, 2026

**Result:** no confirmed secret exposure or critical/high-severity issue found in the reviewed repository. This supports publishing the source after the account-side checks below; it does not certify a public deployment or guarantee the absence of vulnerabilities. Repository visibility remains private.

## Fresh audit scope and evidence

Baseline: commit `5ec286cb1b46b0342481474eabda00f67ee0c04e`. Refreshed all remote refs and tags before scanning. GitHub reports one branch (`main`), no tags, pull requests, issues, releases, Actions artifacts, environments, deployments, repository Actions secrets/variables, webhooks or deploy keys. Wiki and Pages are disabled.

| Check | Result |
| --- | --- |
| Gitleaks 8.30.1, complete reachable Git history | 16 commits; no findings |
| Exact comparison against configured local credential | 1 value across 175 historical blobs; zero matches; value never printed |
| Gitleaks publishable file snapshot | 69 files, 11.80 MB, including models/screenshots; no findings |
| GitHub metadata and latest security CI log | No publication leak found; see authenticated API note below |
| npm audit, including dev dependencies | 147 dependencies, zero known vulnerabilities |
| govulncheck 1.11.0 with Go 1.27.5 | No vulnerabilities found |
| Backend regression tests and go vet | Passed |
| Frontend regression tests and production build | 53 tests passed; build passed; existing Cesium size warning |
| Existing GitHub security workflow at baseline | Passed, including Linux race detector |

The authenticated repository API returned a `temp_clone_token` in its private response. Gitleaks correctly flagged this credential in the ignored local audit cache, not in source or public CI logs. It was removed from that cache without displaying its value; the remaining metadata/log scan passed. No audit cache or unredacted output is committed.

Only the latest security workflow log was downloaded and scanned, not every historical Actions log. The latest run is [available here](https://github.com/mahijeetreddy/Parallax/actions/runs/52589887794). Deleted refs, inaccessible GitHub data, account sessions and third-party service configuration are outside the verified scope.

## Findings addressed

- **Low: database error disclosure over WebSockets.** Failed position writes could send SQLite/internal error text to authenticated clients. Only explicit validation errors now reach clients; unexpected failures return a generic message. A regression test forces a database error and verifies the wire response.
- **Defense in depth: HTML template interpolation.** Place labels are now escaped before insertion into the shell. Current labels are bundled constants, so this was not an established remotely exploitable XSS vulnerability. A DOM test verifies hostile markup remains literal text.
- Added malformed/oversized JSON and expired-session regression coverage. Extended ignore rules for SQLite WAL/SHM sidecars.

Manual review covered parameterized queries, session ownership and expiry, challenge replay protection, HTTP/WebSocket origins, message/body limits, rate limits, connection capacity/deadlines, DOM sinks, credential storage, local camera processing and workflow permissions. Existing ownership, replay and WebSocket-origin/authentication tests passed. The workflow uses immutable action refs, read-only permissions, no persisted checkout credential, no production secrets and no `pull_request_target` execution.

## Outstanding checks and deployment risks

1. **Before publication: credential ownership check.** The Cesium browser token was not found in Git, but its account-side scopes, allowed URLs and quotas were not inspected. All `VITE_*` values become public when bundled. Keep the token limited to required read-only assets and intended sites. Revoke any real credential disclosed outside Git; a clean repository scan cannot undo that disclosure.
2. **GitHub protection gap.** Dependabot is enabled with no alerts. Secret scanning is disabled and Code scanning is not enabled. The rulesets API returns an entitlement error for this private repository; branch protection was not established. After changing visibility, enable/verify secret scanning, push protection, CodeQL and a rule requiring the security workflow on main. Repository Actions defaults are read-only and cannot approve pull requests. See [GitHub security settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-security-and-analysis-settings-for-your-repository).
3. **Public-service availability risk.** Rate limits bound request frequency but not lifetime database growth. There is no automated expiry cleanup or per-session storage quota. Add retention, storage monitoring and edge abuse controls before hosting an unrestricted public API. Direct-peer limits currently aggregate users behind a reverse proxy.
4. **Public-service privacy and transport.** Session tokens reside in localStorage and SQLite; XSS or access to those stores can expose visits. Production needs HTTPS/WSS, private database backups, tested deployment-specific CSP/security headers and host/proxy configuration. The origin guard compares scheme validity and authority, not an explicitly configured canonical external origin. It is not a substitute for deployment host validation.
5. **Leaderboard integrity limitation.** Challenge coordinates necessarily reach the browser to render the location, so clients can derive correct guesses. Anonymous names are not verified identities. Scores are recreational and must not be used for prizes or authorization.
6. **Scope limitations.** This was source review, targeted local regression testing and dependency/secret scanning, not a full external penetration test or dependency source-code audit. Author metadata becomes public with Git history; screenshots were reviewed in the preceding audit. No production service was probed.

The earlier review and remediation evidence follows.

---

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
