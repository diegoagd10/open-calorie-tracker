import * as Sentry from '@sentry/nextjs'
import { rememberToday } from './app/_shared/_lib/follow-today'
import { REPORTED_DATA } from './app/_shared/_lib/reported-data'

const keepUntilSent = Sentry.makeBrowserOfflineTransport(Sentry.makeFetchTransport)

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tunnel: process.env.NEXT_PUBLIC_SENTRY_TUNNEL ?? '',
  transport: (options: Parameters<typeof keepUntilSent>[0]) =>
    keepUntilSent({ ...options, flushAtStartup: true }),
  ignoreErrors: ['ApiFailure'],
  dataCollection: REPORTED_DATA,
  tracesSampleRate: 1.0,
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  integrations: [Sentry.replayIntegration()],
})

rememberToday()

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
