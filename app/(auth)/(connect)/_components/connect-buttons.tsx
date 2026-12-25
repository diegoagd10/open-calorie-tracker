'use client'

import * as Sentry from '@sentry/nextjs'
import { useState } from 'react'
import { AccessList } from '../../../_shared/_components/access-list'
import { Alert } from '../../../_shared/_components/alert'
import { Button } from '../../../_shared/_components/button'
import { authClient } from '../../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../../_shared/_lib/messages'
import type { Area } from '../../../_shared/_lib/outside-access.model'
import { AREAS, describeArea, isAreaOf } from '../../../_shared/_lib/outside-scopes'

type ConnectButtonsProps = { app: string; scopes: string[] }

export function ConnectButtons({ app, scopes }: ConnectButtonsProps) {
  const [off, setOff] = useState<Area[]>([])
  const [choice, setChoice] = useState<'allow' | 'cancel'>()
  const [failed, setFailed] = useState(false)

  const allowed = scopes.filter((scope) => !off.some((area) => isAreaOf(area, scope)))
  const asked = AREAS.filter((area) => scopes.some((scope) => isAreaOf(area, scope)))

  const answer = async (picked: 'allow' | 'cancel'): Promise<void> => {
    setChoice(picked)
    setFailed(false)
    try {
      const result = await authClient.oauth2.consent({
        accept: picked === 'allow',
        ...(picked === 'allow' && { scope: allowed.join(' ') }),
      })
      if (result.error === null) return
    } catch (failure) {
      Sentry.captureException(failure)
    }
    setFailed(true)
    setChoice(undefined)
  }

  return (
    <>
      <AccessList
        label={`What ${app} can reach`}
        areas={asked.map((area) => describeArea(area, app, allowed, scopes))}
        disabled={choice !== undefined}
        onChange={(area, on) =>
          setOff((all) => (on ? all.filter((one) => one !== area) : [...all, area]))
        }
      />
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
      <Button
        pending={choice === 'allow'}
        disabled={choice !== undefined || off.length === asked.length}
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
