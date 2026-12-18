import type { Profile } from '@open-calorie-tracker/shared'
import { useQuery } from '@tanstack/react-query'
import { requestJson } from '@/lib/request-json'
import { useLogInWhenExpired } from '../use-log-in-when-expired'

export const useProfile = () => {
  const query = useQuery({
    queryKey: ['profile'],
    queryFn: () => requestJson<Profile>('/api/profile'),
  })
  const expired = useLogInWhenExpired(query.error)
  return { profile: query.data, failed: query.isError && !expired }
}
