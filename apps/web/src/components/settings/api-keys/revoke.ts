import { revokeApiKey } from '@/app/settings/actions'
import { type Outcome, logInAgain } from '@/components/requests'

export const revoke = async (id: number): Promise<Outcome> => {
  const { status } = await revokeApiKey(id).catch(() => ({ status: 'failed' as const }))
  if (status === 'unauthorized') logInAgain()
  return status === 'invalid' ? 'failed' : status
}
