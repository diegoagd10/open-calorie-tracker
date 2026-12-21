import type { ReactNode } from 'react'

type AuthPageProps = { title: string; description: string; children: ReactNode }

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
