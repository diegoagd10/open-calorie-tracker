import { PageShell } from '../../../_shared/ui/PageShell'
import { LoginForm } from '../_components/LoginForm'

export const metadata = { title: 'Log in' }

export default function LoginPage() {
  return (
    <PageShell title="Log in">
      <LoginForm />
    </PageShell>
  )
}
