import { z } from 'zod'

export const BuiltRoutes = z.record(z.string(), z.string())
