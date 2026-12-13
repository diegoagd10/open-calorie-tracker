import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { gateway } from './gateway.ts'
import { callback, resource } from './identity.ts'

process.umask(0o077)

const apiPort = z.coerce.number().int().min(1024).max(65535).parse(process.argv[2])
const redirect = z
  .url({ protocol: /^https$/ })
  .refine((value) => {
    const url = new URL(value)
    return !url.username && !url.password && !url.hash && !value.includes('*')
  })
  .optional()
  .parse(process.argv[3])
const { clientId, server } = await gateway({
  api: 'http://127.0.0.1:' + apiPort,
  key: z.string().startsWith('oct_live_').parse(process.env['OCT_API_KEY']),
  password: z.string().min(16).parse(process.env['GATEWAY_PASSWORD']),
  secret: z.string().min(32).parse(process.env['BETTER_AUTH_SECRET']),
  directory: z.string().refine(isAbsolute).parse(process.env['OCT_DATA_DIR']),
  redirect: redirect ?? callback,
})
process.once('SIGTERM', () => server.close())
if (process.send) process.send({ clientId })
else console.log(JSON.stringify({ clientId, resource }))
