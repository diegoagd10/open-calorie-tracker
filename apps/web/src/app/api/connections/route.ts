import { fetchConnections } from '@/clients/connections'
import { relayWithSession } from '../relay'

export async function GET() {
  const response = await relayWithSession(fetchConnections)
  response.headers.set('Cache-Control', 'no-store')
  return response
}
