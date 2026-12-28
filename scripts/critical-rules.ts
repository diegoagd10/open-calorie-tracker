import type { CriticalReason, CriticalRule } from './critical-change.model.ts'

const RUNS_IN_PRODUCTION =
  /^(?!(?:e2e|exploration|scripts|\.agents|\.claude|\.codex|\.github)\/|.*\.md$|playwright\.config|drizzle\.config|pnpm-lock)/

export const THIS_NOTICE: CriticalReason = {
  title: 'This notice',
  harm: 'If this is wrong, the next dangerous change arrives without a warning.',
}

export const RULES: CriticalRule[] = [
  {
    title: 'Where the data is saved',
    harm: 'If this is wrong, the app opens empty and every deploy deletes what was saved since the last one.',
    files: /^app\/_shared\/_lib\/database\.ts$/,
  },
  {
    title: 'Where the data is saved',
    harm: 'If this is wrong, the app opens empty and every deploy deletes what was saved since the last one.',
    files: RUNS_IN_PRODUCTION,
    lines: /DATABASE_URL|\/data\b|\bsqlite\.db\b|\bVOLUME\b/,
  },
  {
    title: 'Whether your passkeys still work',
    harm: 'If this is wrong, no passkey opens the app and everyone is signed out.',
    files: /^app\/_shared\/_lib\/auth\.ts$/,
    lines: /\brpID\b|BETTER_AUTH_(?:URL|SECRET)|\bauthSecret\b|\bsecret\b|\bbaseURL\b/,
  },
  {
    title: 'Who can enter without signing in',
    harm: 'If this is wrong, anyone on the internet can read or change your data.',
    files:
      /^(?:proxy|middleware)\.ts$|^app\/_shared\/_lib\/(?:auth|public-pages|registration-access|entry-code|current-session)\.ts$|^app\/\(auth\)\/\(endpoints\)\//,
  },
  {
    title: 'Who can enter without signing in',
    harm: 'If this is wrong, anyone on the internet can read or change your data.',
    files: /^app\/_shared\/_lib\/private-route\.ts$/,
    lines: /session|signedOut/i,
  },
  {
    title: 'What an outside app such as Claude can do',
    harm: 'If this is wrong, an app you did not approve can read or change your data.',
    files: /^app\/_shared\/_lib\/outside-apps\.ts$|^app\/\(mcp\)\//,
  },
  {
    title: 'What private data leaves the app',
    harm: 'If this is wrong, your data or your session is sent in the error reports, and it cannot be taken back.',
    files:
      /^app\/_shared\/_lib\/reported-data\.ts$|^instrumentation(?:-client)?\.ts$|^sentry\..*\.ts$|^patches\/drizzle-orm/,
  },
  {
    title: 'Protection against malicious packages',
    harm: 'If this is wrong, a stolen package can run its code inside the app.',
    files: /^pnpm-workspace\.yaml$|^\.npmrc$/,
    lines: /minimumReleaseAge|trustPolicy|registry|: true\b/,
  },
  {
    ...THIS_NOTICE,
    files:
      /^\.github\/workflows\/(?:guard|critical)-changes\.yml$|^scripts\/(?:guard|critical)-[\w-]+\.(?:ts|json)$|^scripts\/pr-door\.ts$/,
  },
]

export const MIGRATION: CriticalReason = {
  title: 'A migration that cannot be undone',
  harm: 'If this is wrong, going back to the old code does not bring the data back.',
}

export const DELETION: CriticalReason = {
  title: 'Code that deletes saved data',
  harm: 'If this is wrong, saved data disappears, and going back to the old code does not bring it back.',
}
