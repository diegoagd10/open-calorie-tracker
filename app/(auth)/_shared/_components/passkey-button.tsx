'use client'

import { useState } from 'react'
import { Alert } from '../../../_shared/_components/alert'
import { Spinner } from '../../../_shared/_components/spinner'

type PasskeyButtonProps = {
  destination?: '/' | '/settings'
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
      window.location.replace(destination)
      return
    }
    setFailed(true)
    setPending(false)
  }

  return (
    <>
      {failed && <Alert>{failure}</Alert>}
      <button
        type="button"
        aria-busy={pending}
        className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full bg-action px-4 text-[15px] font-semibold text-on-action transition-colors enabled:hover:bg-action-hover disabled:opacity-80 sm:text-base"
        disabled={pending}
        onClick={() => void handleClick()}
      >
        {pending ? (
          <Spinner />
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-[22px] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="9" cy="7" r="4" />
            <path d="M2 20v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 2.5.55" />
            <circle cx="18.5" cy="12.5" r="3.2" />
            <path d="M18.5 16v6m0-3.5h2m-2 3h1.5" />
          </svg>
        )}
        {label}
      </button>
    </>
  )
}
