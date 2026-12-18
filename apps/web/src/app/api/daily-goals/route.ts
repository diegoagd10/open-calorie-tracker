import { fetchDailyGoals } from '@/clients/daily-goals'
import { relayWithSession } from '../relay'

export function GET() {
  return relayWithSession((token) => fetchDailyGoals(token))
}
