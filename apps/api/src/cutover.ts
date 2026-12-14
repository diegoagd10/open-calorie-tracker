import { convertOffline } from './db/offline-cutover.js'

try {
  await convertOffline(process.env)
  console.log('Web cutover verified')
} catch {
  console.error('Web cutover stopped')
  process.exitCode = 1
}
