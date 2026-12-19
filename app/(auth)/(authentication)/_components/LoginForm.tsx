'use client'

import { useState, type FormEvent } from 'react'

type LoginState =
  | { kind: 'idle' }
  | { kind: 'submitting' }
  | { kind: 'signed-in'; name: string; role: string }
  | { kind: 'failed'; error: string }

export function LoginForm() {
  const [state, setState] = useState<LoginState>({ kind: 'idle' })

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setState({ kind: 'submitting' })
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      })
      const data = (await res.json()) as {
        user?: { name: string }
        role?: string
        error?: string
      }
      if (res.ok && data.user && data.role) {
        setState({ kind: 'signed-in', name: data.user.name, role: data.role })
      } else {
        setState({ kind: 'failed', error: data.error ?? 'Login failed' })
      }
    } catch {
      setState({ kind: 'failed', error: 'Could not reach the API' })
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <label>
        Email <input name="email" type="email" required autoComplete="username" />
      </label>
      <label>
        Password <input name="password" type="password" required autoComplete="current-password" />
      </label>
      <button type="submit" disabled={state.kind === 'submitting'}>
        Log in
      </button>
      {state.kind === 'signed-in' && (
        <p role="status">
          Signed in as {state.name} ({state.role})
        </p>
      )}
      {state.kind === 'failed' && <p role="alert">{state.error}</p>}
    </form>
  )
}
