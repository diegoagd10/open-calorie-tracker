import { connection } from 'next/server'
import { registrationAccess } from '../../../_shared/_lib/registration-access'
import { AuthPage } from '../../_shared/_components/auth-page'
import { CreateAccountButton } from '../_components/create-account-button'

export const metadata = { title: 'Create account · Open Calorie Tracker' }

export default async function RegisterPage() {
  await connection()
  const access = registrationAccess()

  if (access === 'closed')
    return (
      <AuthPage
        title="Create account"
        description="Set SETUP_CODE on the server to create the account."
      >
        {null}
      </AuthPage>
    )

  return (
    <AuthPage
      title="Create account"
      description="Use a passkey on this device to set up the tracker’s only account."
    >
      <CreateAccountButton needsSetupCode={access === 'setup-code'} />
    </AuthPage>
  )
}
