import { AuthPage } from '../../_shared/_components/auth-page'
import { EntryCodeButton } from '../_components/entry-code-button'
import { SignInButton } from '../_components/sign-in-button'

export const metadata = { title: 'Sign in · Open Calorie Tracker' }

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { from, sig } = await searchParams

  const destination = from === '/settings' ? '/settings' : '/'

  return (
    <AuthPage title="Sign in" description="Welcome back. Use your passkey to continue.">
      <SignInButton destination={sig ? 'asked-by-app' : destination} />
      {!sig && <EntryCodeButton destination={destination} />}
    </AuthPage>
  )
}
