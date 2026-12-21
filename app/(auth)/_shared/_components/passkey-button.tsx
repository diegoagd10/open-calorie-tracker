'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Alert } from '../../../_shared/_components/alert'

type PasskeyButtonProps = {
  label: string
  failure: string
  ceremony: () => Promise<{ error: unknown }>
}

export function PasskeyButton({ label, failure, ceremony }: PasskeyButtonProps) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const handleClick = async () => {
    setPending(true)
    setFailed(false)
    const result = await ceremony().catch((error: unknown) => ({ error }))
    if (!result.error) {
      router.replace('/')
      return
    }
    setFailed(true)
    setPending(false)
  }

  return (
    <>
      {failed && <Alert>{failure}</Alert>}
      <button type="button" disabled={pending} onClick={() => void handleClick()}>
        {label}
      </button>
    </>
  )
}
