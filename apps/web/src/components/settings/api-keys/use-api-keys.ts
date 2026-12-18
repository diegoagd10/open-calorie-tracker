import type { ApiKey } from '@open-calorie-tracker/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { sendRequest } from '@/components/requests'
import { useLogInWhenExpired } from '@/components/use-log-in-when-expired'
import { requestJson } from '@/lib/request-json'

export const API_KEYS_URL = '/api/api-keys'

const API_KEYS_KEY = ['api-keys']

export const useApiKeys = () => {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: API_KEYS_KEY,
    queryFn: () => requestJson<ApiKey[]>(API_KEYS_URL),
  })
  const expired = useLogInWhenExpired(query.error)
  const removal = useMutation({
    mutationFn: async (id: number) =>
      (await sendRequest('DELETE', `${API_KEYS_URL}/${id}`)).outcome,
  })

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
    remove: removal.mutateAsync,
  }
}
