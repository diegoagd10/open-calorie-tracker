'use client'

import { useRef, useState } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { Spinner } from '../../_shared/_components/spinner'
import { authClient } from '../../_shared/_lib/auth-client'
import { GENERIC_ERROR_MESSAGE } from '../../_shared/_lib/messages'

export function LogOutButton() {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const running = useRef(false)

  const handleClick = async (): Promise<void> => {
    if (running.current) return
    running.current = true
    setPending(true)
    setFailed(false)
    const result = await authClient.signOut().catch(() => null)
    if (result && result.error === null) {
      window.location.replace('/login')
      return
    }
    running.current = false
    setPending(false)
    setFailed(true)
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.035em]">Account</h2>
          <p className="mt-1.5 text-[15px] text-muted sm:text-base">Signed in with a passkey</p>
        </div>
        <button
          type="button"
          className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-muted px-5 text-[15px] font-semibold transition-colors hover:bg-soft disabled:text-muted"
          disabled={pending}
          aria-busy={pending}
          onClick={() => void handleClick()}
        >
          {pending ? (
            <Spinner />
          ) : (
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="size-5"
              stroke="currentColor"
              strokeWidth="1.7"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m0-8h11m-5-5 5 5-5 5" />
            </svg>
          )}
          Log out
        </button>
      </div>
      {failed && <Alert>{GENERIC_ERROR_MESSAGE}</Alert>}
    </div>
  )
}
