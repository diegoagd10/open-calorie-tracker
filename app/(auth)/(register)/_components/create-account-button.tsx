'use client'

import { authClient } from '../../../_shared/_lib/auth-client'
import { PasskeyButton } from '../../_shared/_components/passkey-button'

export function CreateAccountButton() {
  return (
    <PasskeyButton
      label="Create account with passkey"
      failure="We couldn’t create your passkey. Please try again."
      ceremony={async () =>
        (await authClient.passkey.addPasskey({ createSession: true })).error === null
      }
    />
  )
}
