# Better Auth MCP prototype · PR #72

Compare the [original OCT server](https://github.com/diegoagd10/open-calorie-tracker/tree/40d1aafc374dc5972945983b51b312645a1a82a1) with the [local prototype](https://github.com/diegoagd10/open-calorie-tracker/tree/7215ddcabcc4362c97a13b694c518f2dbd65bbfe/prototypes/delegate). The test client and test account run locally. This run did not use a hosted ChatGPT or Claude account.

## Before

[HTTP results](before-http.txt) show 401 without an OAuth challenge, missing discovery documents, and working API key and JWT access. [Login](before.png), [MCP tests](before-mcp-tests.txt), [Docker features](before-features.txt), and [formal checks](before-formal.txt) cover the base commit.

## After

The [browser and MCP probe](after-probe.txt) exercised both consent decisions, PKCE, read access, write denial, and refresh. The separate MCP SDK check performed initialize, tools/list and tools/call. It compared the full response of get_daily_log with the [seeded REST response](daily-log.json) after the browser logged 16 fl oz of water.

![Allow read access to the test daily log](consent.png)

The [HTTP trace](after-http.txt) lists the local requests made through Node, with methods, paths, and status codes only. The optional GET stream returns 405 because OCT uses stateless POST. The browser handles redirects separately. No credentials or query strings are included.

[Original routes](after-legacy.txt) · [MCP tests](after-mcp-tests.txt) · [Docker features](after-features.txt) · [Formal checks](after-formal.txt)

Run the probe from the linked prototype README. The gateway uses the Docker API directly. The Nest and separate issuer launchers use the built API against a disposable copy of the same seeded SQLite database. The PR links the full control-oct transcript and feature screenshots.
