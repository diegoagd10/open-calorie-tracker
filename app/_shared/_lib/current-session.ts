import type { Auth } from 'better-auth'
import { headers } from 'next/headers'
import { sessionFor } from './auth'

export const currentSession = async (): Promise<Auth['$Infer']['Session'] | null> =>
  sessionFor(await headers())
