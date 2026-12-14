# Check OCT authentication request budgets

Use Node 26 from a clean checkout of OCT with the frozen dependencies installed. Start each copy with the verification skill on its own web port. Use local builds and synthetic data. The probe changes the test database. Run it separately from the feature recipes.

## Measure the base before editing

Run these commands at the root of the checkout. Set `P` to the directory containing these scripts.

```bash
BASE=$(git rev-parse HEAD)
node "$P/measure.mjs" /tmp/before.json LKM "4610:$BASE"
```

## Compare the base and candidate

Use two worktrees when possible. Run the base on port 4610 and the candidate on 4630. Use the same project configuration and fixtures on both. Run this in the candidate checkout and retain the exact base SHA above.

```bash
HEAD_SHA=$(git rev-parse HEAD)
node "$P/measure.mjs" /tmp/paired.json LKM "4610:$BASE" "4630:$HEAD_SHA"
node "$P/compare.mjs" /tmp/paired.json
```

For separate measurements, pass the two reports in chronological order. This method cannot isolate drift between runs. The summary marks it as noninterleaved.

```bash
node "$P/measure.mjs" /tmp/after.json LKM "4630:$HEAD_SHA"
node "$P/compare.mjs" /tmp/before.json /tmp/after.json
```

Use any subset of `LKMS`. Run `node --test "$P/compare.test.mjs"` to check the budget calculations. Stop the test instances with the verification skill after collecting evidence.

## What each sample measures

Each serial sample includes the localhost HTTP request, the response body, and checks of the returned data. The report excludes setup, build, teardown, and five warmups before each of three rounds. A separate five-request burst checks concurrency. Each round has 50 serial samples per operation. The comparison checks the median of the three p95 values against the existing route budget in the plan. This check detects a budget breach. It does not attribute a speed change to any component.

- L checks a real login and a rejected login. Each rejection uses a fresh unknown username and the same synthetic password. The lockout key combines IP and username.
- K exchanges a new temporary API key and reads a water entry by ID with an exchanged JWT.
- M initializes the MCP client, checks all 14 advertised names, and reads a food entry. The probe compares the read with the REST response.
- S requests diary HTML with a login session. It also checks the expired test JWT redirect and the resulting login HTML. Check the number of backend session requests separately in the web tests. Use a local instance with the test JWT configuration.

The script removes the entries and revokes its test key. A synthetic serving size remains until the test instance stops. Reports contain no response bodies or credentials.
