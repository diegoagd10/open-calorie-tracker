import type { FormEvent, ReactNode } from 'react'
import { Alert } from '../../_shared/alert'

type AuthFormProps = {
  title: string
  description: string
  submitLabel: string
  canSubmit: boolean
  pending: boolean
  error: ReactNode
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  children: ReactNode
}

export function AuthForm({
  title,
  description,
  submitLabel,
  canSubmit,
  pending,
  error,
  onSubmit,
  children,
}: AuthFormProps) {
  return (
    <main>
      <p>Open Calorie Tracker</p>
      <form noValidate aria-labelledby="auth-form-title" onSubmit={onSubmit}>
        <h1 id="auth-form-title">{title}</h1>
        <p>{description}</p>
        {error !== undefined && <Alert>{error}</Alert>}
        {children}
        <button type="submit" disabled={!canSubmit} aria-busy={pending}>
          {submitLabel}
        </button>
      </form>
    </main>
  )
}
