'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { IntroActions } from '../../_shared/_components/intro'
import { Note } from '../../_shared/_components/note'
import { authClient } from '../../_shared/_lib/auth-client'
import { PASSKEY_FAILED_MESSAGE } from '../../_shared/_lib/messages'

export function AddPasskey() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string>()

  const add = (): void =>
    startTransition(async () => {
      setAdded(false)
      setError(undefined)
      try {
        const { error: refusal } = await authClient.passkey.addPasskey()
        if (refusal === null) {
          setAdded(true)
          router.refresh()
        } else
          setError(
            'code' in refusal && refusal.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
              ? 'This device already has a passkey for this address.'
              : PASSKEY_FAILED_MESSAGE,
          )
      } catch (failure) {
        Sentry.captureException(failure)
        setError(PASSKEY_FAILED_MESSAGE)
      }
    })

  return (
    <IntroActions>
      <Button icon="passkey" pending={pending} onClick={add}>
        Add passkey
      </Button>
      {added && <Note live>Passkey added.</Note>}
      {error && <Alert>{error}</Alert>}
    </IntroActions>
  )
}
