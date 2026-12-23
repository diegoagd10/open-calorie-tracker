'use client'

import * as Sentry from '@sentry/nextjs'
import { useState, useTransition } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Button } from '../../_shared/_components/button'
import { Note } from '../../_shared/_components/note'
import { OneTimeCode } from '../../_shared/_components/one-time-code'
import { Section } from '../../_shared/_components/section'
import { authClient } from '../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'

export function EntryCodeSection() {
  const [pending, startTransition] = useTransition()
  const [code, setCode] = useState<string>()
  const [failed, setFailed] = useState(false)

  const create = (): void =>
    startTransition(async () => {
      setFailed(false)
      try {
        const { data } = await authClient.oneTimeToken.generate()
        setCode(data?.token)
        setFailed(data === null)
      } catch (failure) {
        Sentry.captureException(failure)
        setFailed(true)
      }
    })

  return (
    <Section
      title="Entry code"
      description="Signs you in where you don’t have a passkey yet."
      action={
        <Button variant="secondary" pending={pending} onClick={create}>
          Create entry code
        </Button>
      }
    >
      {code && (
        <>
          <OneTimeCode>{code}</OneTimeCode>
          <Note>Works once, for 30 minutes. Logging out here cancels it.</Note>
        </>
      )}
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </Section>
  )
}
