import { fetchServingSizes } from '@/clients/serving-sizes'
import { relayWithSession } from '../relay'

export function GET() {
  return relayWithSession((token) => fetchServingSizes(token))
}
