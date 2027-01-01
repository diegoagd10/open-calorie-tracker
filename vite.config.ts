import { defineConfig } from 'vite-plus'

const READ = 'Read data in a Server Component and refresh it with router.refresh().'
const CHANGE =
  'Change data with a Server Action, or with the generated client if openapi.yaml says why.'
const ANSWER = 'Answer with privateChange and the response type orval generated.'
const MODEL = 'Use the models orval generates from openapi.yaml.'
const FORMAT =
  'Format numbers, dates and times with app/_shared/_lib/formatters.ts, which reuses each formatter. Creating one for every meal ran the server out of memory.'

const EFFECT_HOOKS = ['useEffect', 'useLayoutEffect', 'useEffectEvent']
const effects = {
  name: 'react',
  importNames: EFFECT_HOOKS,
  message: READ,
}
const allowedEffects = {
  name: 'react',
  importNames: ['useEffect'],
  message: READ,
}
const libraries = ['@tanstack/react-query', 'swr', 'axios', 'ky'].map((name) => ({
  name,
  message: `${READ} ${CHANGE}`,
}))
const requests = ['fetch', 'XMLHttpRequest', 'EventSource', 'WebSocket', 'sendBeacon'].map(
  (name) => ({ name, message: CHANGE }),
)

const intl = { name: 'Intl', message: FORMAT }
const formatting = ['Intl', 'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].map(
  (property) => ({ property, message: FORMAT }),
)

const clockStarters = ['install', 'setFixedTime', 'setSystemTime'].map((property) => ({
  property,
  message:
    'Start the simulated clock with installClock(page, time) from e2e/clock.ts. Without it Sentry can cancel the timers of the app and the spec fails now and then.',
}))

const switchedOffTests = ['skip', 'fixme', 'fail'].map((property) => ({
  property,
  message: 'Fix the test or remove it. The owner approves a removed test.',
}))

const reactEffects = EFFECT_HOOKS.map((property) => ({
  object: 'React',
  property,
  message: READ,
}))
const allowedReactEffects = [{ object: 'React', property: 'useEffect', message: READ }]
const LAYOUT_EFFECT_FILES = [
  'app/_shared/_components/today.tsx',
  'app/_shared/_components/dialog.tsx',
  'app/_shared/_components/ruler.tsx',
  'app/(daily-log)/_lib/use-water-log.ts',
  'app/(daily-log)/_lib/use-food-changes.ts',
  'app/(daily-log)/_lib/use-weigh-in.ts',
  'app/(daily-log)/_components/refresh-after-seen.tsx',
  'app/(goals)/_components/goal-setting.tsx',
]

export default defineConfig({
  lint: {
    rules: { 'no-unused-vars': 'error' },
    ignorePatterns: ['**/.next/**', '**/next-env.d.ts'],
    plugins: ['typescript', 'react', 'nextjs'],
    overrides: [
      {
        files: ['app/**'],
        rules: {
          'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
          'no-restricted-globals': ['error', ...requests, intl],
          'no-restricted-properties': [
            'error',
            ...requests.map(({ name, message }) => ({ property: name, message })),
            ...formatting,
            ...reactEffects,
          ],
          'no-restricted-imports': ['error', { paths: [effects, ...libraries] }],
        },
      },
      {
        files: LAYOUT_EFFECT_FILES,
        rules: {
          'no-restricted-properties': [
            'error',
            ...requests.map(({ name, message }) => ({ property: name, message })),
            ...formatting,
            ...allowedReactEffects,
          ],
          'no-restricted-imports': ['error', { paths: [allowedEffects, ...libraries] }],
        },
      },
      {
        files: ['app/_shared/_lib/formatters.ts'],
        rules: { 'no-restricted-globals': ['error', ...requests] },
      },
      {
        files: ['app/(mcp)/mcp/route.ts'],
        rules: {
          'no-restricted-properties': [
            'error',
            ...['window', 'globalThis', 'self'].flatMap((object) =>
              requests.map(({ name, message }) => ({ object, property: name, message })),
            ),
            ...formatting,
            ...reactEffects,
          ],
        },
      },
      {
        files: ['app/**/api/**/route.ts'],
        excludeFiles: ['app/(auth)/**', 'app/(api-docs)/**'],
        rules: {
          'no-restricted-globals': [
            'error',
            ...requests,
            intl,
            { name: 'Response', message: ANSWER },
          ],
          'no-restricted-imports': [
            'error',
            {
              paths: [
                { name: 'zod', message: MODEL },
                { name: 'next/server', importNames: ['NextResponse'], message: ANSWER },
              ],
              patterns: [{ group: ['**/*.model'], message: MODEL }],
            },
          ],
          'no-restricted-exports': ['error', { restrictedNamedExports: ['GET', 'HEAD'] }],
        },
      },
      {
        files: ['e2e/**'],
        excludeFiles: ['e2e/clock.ts'],
        rules: {
          'no-restricted-properties': ['error', ...clockStarters, ...switchedOffTests],
        },
      },
      {
        files: ['e2e/clock.ts'],
        rules: { 'no-restricted-properties': ['error', ...switchedOffTests] },
      },
    ],
  },
  fmt: {
    ignorePatterns: ['drizzle/meta/**'],
    semi: false,
    singleQuote: true,
    printWidth: 100,
  },
})
