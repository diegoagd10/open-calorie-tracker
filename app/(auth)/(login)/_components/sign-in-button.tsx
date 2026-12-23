'use client'

import { authClient } from '../../../_shared/_lib/auth-client'
import { PasskeyButton } from '../../_shared/_components/passkey-button'

type SignInButtonProps = { destination: '/' | '/settings' | 'asked-by-app' }

export function SignInButton({ destination }: SignInButtonProps) {
  return (
    <PasskeyButton
      destination={destination}
      label="Sign in with passkey"
      failure="We couldn’t sign you in with a passkey. Please try again."
      ceremony={async () => (await authClient.signIn.passkey()).error === null}
    />
  )
}
