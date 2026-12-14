import { provisionReader } from './auth/oauth/provision.js'

try {
  await provisionReader(process.env)
  console.log('OAuth reader verified')
} catch {
  console.error('OAuth reader provisioning failed')
  process.exitCode = 1
}
