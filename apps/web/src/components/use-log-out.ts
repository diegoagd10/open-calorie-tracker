import { useCallback, useState } from 'react'
import { logOut } from '@/app/log-out'
import { LOGOUT_WARNING } from '@/lib/logout-warning'

const requestLogOut = async () => {
  const result = await logOut().catch(() => undefined)
  if (result === undefined) return undefined
  return result.confirmed ? '/login' : `/login#${LOGOUT_WARNING.id}`
}

export const useLogOut = () => {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const logOut = useCallback(async () => {
    setPending(true)
    setFailed(false)
    const destination = await requestLogOut()
    if (destination !== undefined) {
      window.location.replace(destination)
      return
    }
    setFailed(true)
    setPending(false)
  }, [])

  return { logOut, pending, failed }
}
