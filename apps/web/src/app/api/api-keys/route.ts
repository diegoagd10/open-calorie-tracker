import { fetchApiKeys } from '@/clients/api-keys'
import { relayWithSession } from '../relay'

export function GET() {
  return relayWithSession((token) => fetchApiKeys(token))
}
