import * as Sentry from '@sentry/nextjs'
import { useRouter } from 'next/navigation'
import { startTransition, useRef, useState } from 'react'
import { ApiFailure } from './api-failure'
import { GENERIC_ERROR_MESSAGE } from './messages'
import type { Submission } from './submission.model'

export const useSubmission = (onClose: () => void): Submission => {
  const router = useRouter()
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const running = useRef(false)

  return {
    pending,
    error,
    submit: async (request) => {
      if (running.current) return
      running.current = true
      setPending(true)
      setError(undefined)
      try {
        await request(requestId)
        startTransition(() => {
          router.refresh()
          setRequestId(crypto.randomUUID())
          setPending(false)
          onClose()
        })
      } catch (failure) {
        Sentry.captureException(failure)
        setPending(false)
        setError(failure instanceof ApiFailure ? failure.message : GENERIC_ERROR_MESSAGE)
      }
      running.current = false
    },
    dismiss: () => {
      if (error !== undefined) router.refresh()
      onClose()
    },
  }
}
