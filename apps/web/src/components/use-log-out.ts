import { useCallback, useState } from 'react'
import { LOGOUT_WARNING } from '@/lib/logout-warning'

const sendLogOut = async () => {
  const response = await fetch('/api/logout', { method: 'POST' }).catch(() => undefined)
  if (response?.ok !== true) return undefined
  const result = response.status === 204 ? { confirmed: true } : { confirmed: false }
  return result.confirmed ? '/login' : `/login#${LOGOUT_WARNING.id}`
}

export const useLogOut = () => {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const logOut = useCallback(async () => {
    setPending(true)
    setFailed(false)
    const destination = await sendLogOut()
    if (destination !== undefined) {
      window.location.replace(destination)
      return
    }
    setFailed(true)
    setPending(false)
  }, [])

  return { logOut, pending, failed }
}
