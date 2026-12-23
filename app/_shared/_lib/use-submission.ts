import { useRouter } from 'next/navigation'
import { startTransition, useRef, useState } from 'react'
import type { Submission } from './submission.model'

export const useSubmission = (onClose: () => void): Submission => {
  const router = useRouter()
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)

  return {
    pending,
    failed,
    submit: async (request) => {
      if (running.current) return
      running.current = true
      setPending(true)
      setFailed(false)
      try {
        await request(requestId)
        startTransition(() => {
          router.refresh()
          setRequestId(crypto.randomUUID())
          setPending(false)
          onClose()
        })
      } catch {
        setPending(false)
        setFailed(true)
      }
      running.current = false
    },
    dismiss: () => {
      if (failed) router.refresh()
      onClose()
    },
  }
}
