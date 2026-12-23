'use client'

import * as Sentry from '@sentry/nextjs'
import { useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Note } from '../../_shared/_components/note'
import { Section } from '../../_shared/_components/section'
import { authClient } from '../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'

export function PasskeySection() {
  const [pending, startTransition] = useTransition()
  const [added, setAdded] = useState(false)
  const [error, setError] = useState<string>()

  const add = (): void =>
    startTransition(async () => {
      setAdded(false)
      setError(undefined)
      try {
        const { error: refusal } = await authClient.passkey.addPasskey()
        if (refusal === null) setAdded(true)
        else
          setError(
            'code' in refusal && refusal.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
              ? 'This device already has a passkey for this address.'
              : 'We couldn’t create your passkey. Please try again.',
          )
      } catch (failure) {
        Sentry.captureException(failure)
        setError(GENERIC_ERROR_MESSAGE)
      }
    })

  return (
    <Section
      title="Passkeys"
      description="A passkey works on one device and at one address."
      action={
        <Button variant="secondary" pending={pending} onClick={add}>
          Add passkey
        </Button>
      }
    >
      {added && <Note>Passkey added.</Note>}
      {error && <Alert>{error}</Alert>}
    </Section>
  )
}
