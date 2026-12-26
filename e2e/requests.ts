import { randomUUID } from 'node:crypto'
import type { Route } from '@playwright/test'
import type { RequestHeaders } from './request-headers.model'

export const newRequest = (): RequestHeaders => ({ 'Idempotency-Key': randomUUID() })

export const loseAnswer = async (route: Route): Promise<void> => {
  await route.fetch()
  await route.abort()
}
