'use client'

import { useRef, useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Section } from '../../_shared/_components/section'
import { authClient } from '../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { forgetPending } from '../../_shared/_lib/pending'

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
      forgetPending()
      window.location.replace('/login')
      return
    }
    running.current = false
    setPending(false)
    setFailed(true)
  }

  return (
    <Section
      title="Account"
      description="Signed in with a passkey"
      action={
        <Button variant="secondary" icon="log-out" pending={pending} onClick={handleClick}>
          Log out
        </Button>
      }
    >
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </Section>
  )
}
