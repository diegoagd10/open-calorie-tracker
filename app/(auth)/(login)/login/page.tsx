import { AuthPage } from '../../_shared/_components/auth-page'
import { SignInButton } from '../_components/sign-in-button'

export const metadata = { title: 'Sign in · Open Calorie Tracker' }

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { from, sig } = await searchParams

  return (
    <AuthPage title="Sign in" description="Welcome back. Use your passkey to continue.">
      <SignInButton destination={sig ? 'asked-by-app' : from === '/settings' ? '/settings' : '/'} />
    </AuthPage>
  )
}
