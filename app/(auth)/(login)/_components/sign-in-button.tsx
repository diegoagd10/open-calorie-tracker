'use client'

import type { SignInButtonProps } from '../_lib/sign-in-button-props.model'
import { authClient } from '../../../_shared/_lib/auth-client'
import { PasskeyButton } from '../../_shared/_components/passkey-button'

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
