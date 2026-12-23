# Shared UI contract

Pages and feature components own data, actions, navigation targets, pending state and error messages. Compose shared UI with semantic props. Keep native markup, SVG, Tailwind, layout, typography, focus rings and interaction states in registered components under `app/_shared/_components/`. A domain's own `_shared` is still a consumer. The root layout owns document setup, font variables and the single global stylesheet import.

## Adding an action

Use the shared Button for both action styles.

```tsx
<Button pending={pending} onClick={save}>Save</Button>
<Button variant="secondary" pending={pending} onClick={logOut}>Log out</Button>
```

Default to primary. Give Button a closed variant union, an optional named icon, a label, an action and a pending boolean. Set type to button by default. Button owns disabled behavior, aria-busy, Spinner and the accessible label during loading. Do not expose className, style, arbitrary element overrides or unrestricted DOM props. A caller that forgets to render Spinner still gets the loading indicator whenever pending is true. Verify this behavior separately in the browser.

For a new choice field use a shared Select with label, options, value and onChange. For the illustrated appearance picker preserve the radio group and keyboard behavior in a shared choice group with a preview component. The feature still persists the selected mode. Extract PageFrame, Heading, Section, navigation links and icons so consumers can compose entire screens without wrappers carrying classes.

## Enforcement

Run from the repository root with dependencies installed.

| Command                                   | Scope                                                                                          |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `node scripts/check-design.ts --boundary` | Consumer markup, visual props, spreads, common DOM styling operations and external stylesheets |
| `node scripts/check-design.ts --styles`   | Registered UI, document shell and global stylesheet integrity                                  |
| `node scripts/check-design.ts`            | Both checks, exit 1 on any finding                                                             |

Register new visual primitives in scripts/design-policy.json under presentation, keyed by their full repository path. It preserves existing arbitrary values only in their recorded positions. It compares ordered JSX attributes per file and tag, including the complete class expression, and checks SHA-256 of globals.css after normalizing CRLF. This catches even a missing focus or motion utility. Whitespace and reordering can also require review. This snapshot does not certify the initial design or measure computed styles.

For a deliberate design change, review the CSS diff and the affected variants in both themes, at narrow and wide widths, with keyboard focus, pending state and reduced motion. Update only the corresponding entries in `scripts/design-policy.json`. For a changed stylesheet, compute the new digest with `tr -d '\r' < app/globals.css | sha256sum` on a standard LF or CRLF checkout. For new variants prefer explicit literal class branches over interpolated values. Keep raw color values in theme tokens. Do not automatically refresh the policy in CI.

## Review safeguards

1. The full contract runs in scripts/check.sh. Require the GitHub Actions check on the protected branch and disallow bypasses.
2. Require independent code owner approval for the UI library, layout, globals.css, design policy, checker, check script, workflows and CODEOWNERS itself. Dismiss stale approvals on new commits. A contributor able to change both the policy and its enforcement without review can simply approve their own exception.
3. Keep independent browser coverage for actual rendering. The appearance spec checks light versus dark body brightness. A wrong action color can leave that assertion green. Add focused rendered checks for contrast, focus visibility and loading states before relying on this gate for visual consistency.

The AST check is conservative. It rejects even unstyled native wrappers and harmless spreads. It cannot prove the origin of arbitrary imported components, aliases, indirect DOM writes or the runtime result of dynamic expressions. It does not inspect dependency output or external assets. Only the combined check covers both sides of the contract.
