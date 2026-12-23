'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Section } from '../../_shared/_components/section'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import { disconnectApp } from '../_lib/connected-apps-actions'

type ConnectedAppSectionProps = { id: string; name: string; access: string }

export function ConnectedAppSection({ id, name, access }: ConnectedAppSectionProps) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [failed, setFailed] = useState(false)

  const disconnect = (): void =>
    startTransition(async () => {
      setFailed(false)
      try {
        await disconnectApp(id)
        router.refresh()
      } catch (failure) {
        Sentry.captureException(failure)
        setFailed(true)
      }
    })

  return (
    <Section
      title={name}
      description={access}
      action={
        <Button variant="secondary" pending={pending} onClick={disconnect}>
          Disconnect
        </Button>
      }
    >
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </Section>
  )
}
