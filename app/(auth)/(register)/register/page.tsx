import { AuthPage } from '../../_shared/_components/auth-page'
import { CreateAccountButton } from '../_components/create-account-button'

export const metadata = { title: 'Create account · Open Calorie Tracker' }

export default function RegisterPage() {
  return (
    <AuthPage
      title="Create account"
      description="Use a passkey on this device to set up the tracker’s only account."
    >
      <CreateAccountButton />
    </AuthPage>
  )
}
