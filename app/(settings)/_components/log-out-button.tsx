'use client'

import { useRef, useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { authClient } from '../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'

export function LogOutButton() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)

  const handleClick = async (): Promise<void> => {
    if (running.current) return
    running.current = true
    setPending(true)
    setFailed(false)
    const result = await authClient.signOut().catch(() => null)
    if (result && result.error === null) {
      window.location.replace('/login')
      return
    }
    running.current = false
    setPending(false)
    setFailed(true)
  }

  return (
    <>
      <button type="button" disabled={pending} onClick={() => void handleClick()}>
        Log out
      </button>
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </>
  )
}
