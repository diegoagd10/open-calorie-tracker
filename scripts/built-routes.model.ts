import { z } from 'zod'

export const BuiltRoutes = z.object({
  staticRoutes: z.object({ page: z.string() }).array(),
  dynamicRoutes: z.object({ page: z.string() }).array(),
})
