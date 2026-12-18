import { useEffect } from 'react'
import { RequestError } from '@/lib/request-json'
import { logInAgain } from './requests'

export const useLogInWhenExpired = (error: unknown) => {
  const expired = error instanceof RequestError && error.status === 401
  useEffect(() => {
    if (expired) logInAgain()
  }, [expired])
  return expired
}
