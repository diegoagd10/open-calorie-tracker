import * as Sentry from '@sentry/nextjs'
import { REPORTED_DATA } from './app/_shared/_lib/reported-data'

export function register(): void {
  if (process.env.NEXT_RUNTIME === 'nodejs') process.setSourceMapsEnabled(true)
  Sentry.init({
    dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
    dataCollection: REPORTED_DATA,
    tracesSampleRate: 1.0,
  })
}

export const onRequestError = Sentry.captureRequestError
