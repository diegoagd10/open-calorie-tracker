'use client'

import { useRef, useState } from 'react'
import { Alert } from '../../../_shared/alert'
import { GENERIC_ERROR_MESSAGE } from '../../../_shared/messages'
import { logOut } from './actions'

export function LogOutButton() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)

  const handleClick = async () => {
    if (running.current) return
    running.current = true
    setPending(true)
    setFailed(false)
    const result = await logOut().catch(() => undefined)
    if (result?.ok) {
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
