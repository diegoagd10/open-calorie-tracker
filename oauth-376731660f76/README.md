# Persistent OAuth · PR #72

Compare the [previous browser run](https://github.com/diegoagd10/open-calorie-tracker/tree/938ce83bfc1408d463c3177669a4340492317cd2/oauth-7215ddcabcc4) at 7215ddcabcc4362c97a13b694c518f2dbd65bbfe with the [persistent server](https://github.com/diegoagd10/open-calorie-tracker/tree/376731660f762c7acc0098bbbd4bca561864e954/prototypes/delegate) at 376731660f762c7acc0098bbbd4bca561864e954. All clients, accounts and servers ran locally. No hosted ChatGPT or Claude account participated.

## Restart results

[Before](before.json), a new process generated a different OAuth client and signing keys. The previous Bearer returned 401. Refresh returned 400.

[After](forced-stops.txt), an independent client drove the normal CLI against a fresh private data directory. Chromium intercepted a custom HTTPS callback locally. Three forced stops tested the boundaries of the grant.

1. Stop after consent. The new process accepted the pending authorization code with PKCE S256.
2. Stop after exchange. The old Bearer and refresh grant returned 200. The rotated Bearer exposed only get_daily_log.
3. Stop after rotation. The rotated access and refresh tokens worked again. Reusing the consumed code returned 400.

[SQLite checks](sqlite.json) show file permissions, row counts, integrity and foreign key checks after the [browser probe](after-probe.txt). It tested consent refusal and approval, session and key continuity, read access and write denial. After restart and refresh, a separate MCP SDK client ran initialize, tools/list and tools/call. The full result matched [REST](daily-log.json) after logging 16 fl oz of water in the browser.

![Read access to the test daily log](consent.png)

[HTTP trace](after-http.txt) · [Original routes](after-legacy.txt) · [MCP tests](after-mcp-tests.txt) · [Docker features](after-features.txt) · [Formal checks](after-formal.txt)

The trace contains methods, paths and status codes only. The optional streaming GET can return 405 on a stateless POST endpoint. The browser handles redirects separately. Run the probe using the linked prototype README. Gateway uses the live test API. Nest and delegate use isolated copies of the seeded SQLite file. The PR links the control-oct transcript and feature screenshots.
