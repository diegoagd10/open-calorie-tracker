import { fetchWeightGoal } from '@/clients/weight-goal'
import { relayWithSession } from '../relay'

export function GET() {
  return relayWithSession((token) => fetchWeightGoal(token))
}
