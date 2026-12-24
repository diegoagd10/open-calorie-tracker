'use client'

import { passkeyClient } from '@better-auth/passkey/client'
import { createAuthClient } from 'better-auth/react'
import { useState } from 'react'
import { TextField } from '../../../_shared/_components/decimal-field'
import { PASSKEY_FAILED_MESSAGE } from '../../../_shared/_lib/messages'
import { PasskeyButton } from '../../_shared/_components/passkey-button'

type CreateAccountButtonProps = { needsSetupCode: boolean }

export function CreateAccountButton({ needsSetupCode }: CreateAccountButtonProps) {
  const [setupCode, setSetupCode] = useState('')

  const createAccount = async (): Promise<boolean> => {
    const client = createAuthClient({
      plugins: [passkeyClient()],
      fetchOptions: { headers: { 'x-setup-code': setupCode.trim() } },
    })
    return (await client.passkey.addPasskey({ createSession: true })).error === null
  }

  return (
    <>
      {needsSetupCode && (
        <TextField inputMode="text" label="Setup code" value={setupCode} onChange={setSetupCode} />
      )}
      <PasskeyButton
        label="Create account with passkey"
        failure={
          needsSetupCode
            ? 'We couldn’t create your account. Check the setup code and try again.'
            : PASSKEY_FAILED_MESSAGE
        }
        ceremony={createAccount}
      />
    </>
  )
}
