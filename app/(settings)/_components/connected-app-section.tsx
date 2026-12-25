'use client'

import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { AccessList } from '../../_shared/_components/access-list'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Section } from '../../_shared/_components/section'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'
import type { AreaAccess } from '../../_shared/_lib/outside-access.model'
import { allowAreas, disconnectApp } from '../_lib/connected-apps-actions'

type ConnectedAppSectionProps = { id: string; name: string; areas: AreaAccess[] }

export function ConnectedAppSection({ id, name, areas }: ConnectedAppSectionProps) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [failed, setFailed] = useState(false)

  const save = (change: () => Promise<void>): void =>
    startTransition(async () => {
      setFailed(false)
      try {
        await change()
        router.refresh()
      } catch (failure) {
        Sentry.captureException(failure)
        setFailed(true)
      }
    })

  return (
    <Section
      title={name}
      description={`You say yes in the chat with ${name}. Here you choose what it can reach.`}
      action={
        <Button variant="secondary" pending={pending} onClick={() => save(() => disconnectApp(id))}>
          Disconnect
        </Button>
      }
    >
      <AccessList
        label={`What ${name} can reach`}
        areas={areas}
        disabled={pending}
        onChange={(changed, on) =>
          save(() =>
            allowAreas(
              id,
              areas
                .filter(({ area, on: was }) => (area === changed ? on : was))
                .map(({ area }) => area),
            ),
          )
        }
      />
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </Section>
  )
}
