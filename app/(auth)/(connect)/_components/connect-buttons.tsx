'use client'

import * as Sentry from '@sentry/nextjs'
import { useState } from 'react'
import { Alert } from '../../../_shared/_components/alert'
import { Button } from '../../../_shared/_components/button'
import { authClient } from '../../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../../_shared/_lib/messages'

export function ConnectButtons() {
  const [choice, setChoice] = useState<'allow' | 'cancel'>()
  const [failed, setFailed] = useState(false)

  const answer = async (picked: 'allow' | 'cancel'): Promise<void> => {
    setChoice(picked)
    setFailed(false)
    const result = await authClient.oauth2
      .consent({ accept: picked === 'allow' })
      .catch((failure: unknown) => {
        Sentry.captureException(failure)
        return null
      })
    if (result && result.error === null) return
    setFailed(true)
    setChoice(undefined)
  }

  return (
    <>
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
      <Button
        pending={choice === 'allow'}
        disabled={choice !== undefined}
        onClick={() => void answer('allow')}
      >
        Allow
      </Button>
      <Button
        variant="secondary"
        pending={choice === 'cancel'}
        disabled={choice !== undefined}
        onClick={() => void answer('cancel')}
      >
        Cancel
      </Button>
    </>
  )
}
