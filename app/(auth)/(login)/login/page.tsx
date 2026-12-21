import { AuthPage } from '../../_shared/auth-page'
import { SignInButton } from './_lib/sign-in-button'

export const metadata = { title: 'Sign in · Open Calorie Tracker' }

export default function LoginPage() {
  return (
    <AuthPage title="Sign in" description="Welcome back. Use your passkey to continue.">
      <SignInButton />
    </AuthPage>
  )
}
