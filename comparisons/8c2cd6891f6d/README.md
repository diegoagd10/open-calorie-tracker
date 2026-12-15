# MCP access comparison

The [baseline](https://github.com/diegoagd10/open-calorie-tracker/commit/1f40b52d68a1a589901338ed6a43b1b37134aff3) and [PR build](https://github.com/diegoagd10/open-calorie-tracker/commit/8c2cd6891f6dad4e3152db39bc8b26d1abd9d491) use synthetic data. Each GIF cycles through the adjacent numbered PNG files.

| View | Before | After |
| --- | --- | --- |
| Create key | ![Create key](before/key.gif) | ![Limit a key](after/key.gif) |
| OAuth consent preview | ![Meals only](before/oauth.gif) | ![Choose tools](after/oauth.gif) |
| Connected apps | ![Legacy grants](before/apps.gif) | ![Per-tool grants](after/apps.gif) |
| Key row | ![Key](before/key-list.png) | ![Permissions](after/key-list.png) |

The key row uses a stub with no key material. Connected apps uses the local grant store. The consent previews render the respective compiled HTML with a synthetic callback and disabled submission. No hosted account or production service participated.

## Tests

[Original test commit](https://github.com/diegoagd10/open-calorie-tracker/commit/3c6e720207d79e081c4059e10ad09ab7f5b81e5a) · [Failing](tests/red.png) · [Passing](tests/green.png) · [Paired clients](tests/clients.png)

Each screenshot in [tests](tests) has its source log beside it. The red summary is the top of the complete failure output. The rollback and format runs compare a disposable implementation using the legacy lookup with the corrected lookup. The format test supersedes the original rollback test.

Run these from an installed checkout with the shared package built.

```sh
pnpm --filter api exec vp test run src/auth/policy/mcp-permissions.spec.ts --reporter=verbose
pnpm --filter api exec vp test run src/auth/policy/delegated.spec.ts test/mcp-parity.e2e-spec.ts --reporter=verbose
pnpm --filter api exec vp test run src/auth/api-keys/api-keys.service.spec.ts --reporter=verbose
```
