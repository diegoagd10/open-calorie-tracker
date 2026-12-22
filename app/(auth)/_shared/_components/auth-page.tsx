import type { AuthPageProps } from '../_lib/auth-page-props.model'

export function AuthPage({ title, description, children }: AuthPageProps) {
  return (
    <main>
      <p>Open Calorie Tracker</p>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </main>
  )
}
