import { z } from 'zod'
import { gateway, resource } from './gateway.ts'

const apiPort = z.coerce.number().int().min(1024).max(65535).parse(process.argv[2])
const redirect = z
  .url({ protocol: /^https$/ })
  .refine((value) => {
    const url = new URL(value)
    return !url.username && !url.password && !url.hash && !value.includes('*')
  })
  .optional()
  .parse(process.argv[3])
const { clientId } = await gateway(
  'http://127.0.0.1:' + apiPort,
  z.string().startsWith('oct_live_').parse(process.env['OCT_API_KEY']),
  z.string().min(16).parse(process.env['GATEWAY_PASSWORD']),
  redirect,
)
console.log({ resource, clientId })
