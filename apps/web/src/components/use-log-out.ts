import { useCallback, useState } from 'react'
import { LOGOUT_WARNING } from '@/lib/logout-warning'

const requestLogOut = async () => {
  try {
    const response = await fetch('/api/logout', { method: 'POST' })
    if (!response.ok) return undefined
    return response.status === 204 ? '/login' : `/login#${LOGOUT_WARNING.id}`
  } catch {
    return undefined
  }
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
