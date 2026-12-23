import { useRef, useState } from 'react'
import type { Submission } from './submission.model'

export const useSubmission = (): Submission => {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)

  const submit = async (request: () => Promise<void>): Promise<void> => {
    if (running.current) return
    running.current = true
    setPending(true)
    setFailed(false)
    try {
      await request()
    } catch {
      setFailed(true)
    }
    running.current = false
    setPending(false)
  }

  return { pending, failed, submit }
}
