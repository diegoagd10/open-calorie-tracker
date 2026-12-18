import type { ApiKey } from '@open-calorie-tracker/shared'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLogInWhenExpired } from '@/components/use-log-in-when-expired'
import { requestJson } from '@/lib/request-json'

const API_KEYS_KEY = ['api-keys']

export const useApiKeys = () => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: API_KEYS_KEY,
    queryFn: () => requestJson<ApiKey[]>('/api/api-keys'),
  })
  const expired = useLogInWhenExpired(query.error)

  const update = (change: (keys: ApiKey[]) => ApiKey[]) =>
    queryClient.setQueryData<ApiKey[]>(API_KEYS_KEY, (current) => change(current ?? []))

  const add = (key: ApiKey) => update((current) => [key, ...current])

  const drop = (id: number) => update((current) => current.filter((key) => key.id !== id))

  return {
    keys: query.data,
    loadedAt: query.dataUpdatedAt,
    failed: query.isError && !expired,
    add,
    drop,
  }
}
