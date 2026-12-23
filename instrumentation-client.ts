import * as Sentry from '@sentry/nextjs'
import { followToday } from './app/_shared/_lib/follow-today'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tunnel: process.env.NEXT_PUBLIC_SENTRY_TUNNEL ?? '',
  tracesSampleRate: 1.0,
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  integrations: [Sentry.replayIntegration()],
})

followToday()

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
