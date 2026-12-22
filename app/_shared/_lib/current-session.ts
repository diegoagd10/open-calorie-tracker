import { headers } from 'next/headers'
import { sessionFor } from './auth'

export const currentSession = async () => sessionFor(await headers())
