'use client'

import { useState } from 'react'
import { Alert } from '../../../_shared/_components/alert'
import { Button } from '../../../_shared/_components/button'

type PasskeyButtonProps = {
  destination?: '/' | '/settings' | 'asked-by-app'
  label: string
  failure: string
  ceremony: () => Promise<boolean>
}

export function PasskeyButton({ destination = '/', label, failure, ceremony }: PasskeyButtonProps) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  const handleClick = async (): Promise<void> => {
    setPending(true)
    setFailed(false)
    const succeeded = await ceremony().catch(() => false)
    if (succeeded) {
      if (destination !== 'asked-by-app') window.location.replace(destination)
      return
    }
    setFailed(true)
    setPending(false)
  }

  return (
    <>
      {failed && <Alert>{failure}</Alert>}
      <Button icon="passkey" pending={pending} onClick={handleClick}>
        {label}
      </Button>
    </>
  )
}
