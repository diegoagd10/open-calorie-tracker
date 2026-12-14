# P28 · Rehearsing account recovery

The P27 Compose stack ignored a request for read access. Protected discovery and MCP both returned 404. P28 keeps OAuth off by default. Enabling it on a prepared API makes discovery return 200 and anonymous MCP return 401. The disposable verification overlay intentionally discards all supplied issuer and reader settings. Its `allExpectedSettings` field is false because those supplied values did not reach the container.

The recovery exercise uses a fresh account and a separate account migrated through the retained P14 image. Each backup contains a valid grant, an outstanding authorization, two API keys and at least one active session. After backup the owner changes the password, revokes one key and adds a diary entry.

An ordinary restart uses the latest database. A separate restored copy gets the latest changes and loses all previous sessions, grants and reader credentials. The replacement password, retained key and latest diary entry work. The previous password, deleted key, old sessions and old OAuth credentials fail. A new approval can read, and the owner disconnects it with OAuth off.

The private exercise uses TLS on container port 443 with no published ports. The production API verifies discovery and the challenge. Consent and token exchanges use the built API with local client metadata and signing keys. Hosted connector approval and production operation require separate verification.

## Temporary public route checks

A separate disposable instance of the same API revision passed all 15 checks on a dedicated, temporary Cloudflare Quick Tunnel with verified TLS 1.3 on port 443. See probes/verified.json for each HTTP response, attempts.txt for the provisioning and local DNS issues, and closed.json for cleanup. The workstation resolver did not resolve the assigned hostname. Cloudflare DNS returned the address, and HTTPS verified the original hostname. No account credentials or diary content were sent through the tunnel. The full two-account recovery exercise ran on the private stack. No hosted connector was installed.


## How to read this evidence

The two videos show Chromium on local production builds with a synthetic account. Only filtered frames from the verification harness reach the encoder. The recording skips credential fields, redirects, and every live key row. The HTTP summaries retain status codes and safe metadata.

The test logs show the failing case and the passing result. The gates folder contains the formal checks, coverage, schema and lint results. ESLint uses its recommended rules and the TypeScript ESLint recommended rules in a separate install. Only new findings fail the comparison. The repository also runs its full Vite+ check.

The recording script uses the local Playwright dependency, Node 26, ffmpeg and a fresh verification instance. Run it from the matching checkout with the web port and an output directory as arguments.
