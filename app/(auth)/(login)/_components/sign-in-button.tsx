'use client'

import { authClient } from '../../../_shared/_lib/auth-client'
import { PasskeyButton } from '../../_shared/_components/passkey-button'

export function SignInButton({ destination }: { destination: '/' | '/settings' }) {
  return (
    <PasskeyButton
      destination={destination}
      label="Sign in with passkey"
      failure="We couldn’t sign you in with a passkey. Please try again."
      ceremony={() => authClient.signIn.passkey()}
    />
  )
}
