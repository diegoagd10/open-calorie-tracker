import { AuthPage } from '../../_shared/_components/auth-page'
import { CreateAccountButton } from '../_components/create-account-button'

export const metadata = { title: 'Create account · Open Calorie Tracker' }

export default function RegisterPage() {
  return (
    <AuthPage
      title="Create account"
      description="Set up the only account of this app with a passkey on this device."
    >
      <CreateAccountButton />
    </AuthPage>
  )
}
