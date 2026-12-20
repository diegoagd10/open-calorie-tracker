'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState } from 'react'
import { GENERIC_ERROR_MESSAGE } from '../../../../_shared/messages'
import { AuthForm } from '../../../_shared/auth-form'
import {
  type Credentials,
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  passwordInput,
  usernameInput,
} from '../../../_shared/credentials'
import { Field } from '../../../_shared/field'
import { logIn } from './actions'

const ERROR_MESSAGES: Record<number, string> = {
  401: 'Invalid username or password',
  423: 'Your account has been locked after too many failed login attempts. Please try again later.',
}

const INPUTS = { username: usernameInput, password: passwordInput }

export function LoginForm() {
  const router = useRouter()
  const [values, setValues] = useState<Credentials>({ username: '', password: '' })
  const [error, setError] = useState<string | undefined>()
  const [pending, setPending] = useState(false)

  const canSubmit = values.username !== '' && values.password !== '' && !pending

  const handleChange = (name: keyof Credentials, value: string) => {
    setValues((current) => ({ ...current, [name]: INPUTS[name](value) }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) return
    setError(undefined)
    setPending(true)
    try {
      const result = await logIn(values)
      if (result.ok) {
        router.replace('/')
        return
      }
      setError(ERROR_MESSAGES[result.status] ?? GENERIC_ERROR_MESSAGE)
    } catch {
      setError(GENERIC_ERROR_MESSAGE)
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthForm
      title="Log in"
      description="Welcome back. Enter your details to continue."
      submitLabel="Log in"
      canSubmit={canSubmit}
      pending={pending}
      error={error}
      onSubmit={handleSubmit}
    >
      <Field
        label="Username"
        name="username"
        type="text"
        autoComplete="username"
        maxLength={USERNAME_MAX_LENGTH}
        value={values.username}
        error={undefined}
        onChange={handleChange}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        maxLength={PASSWORD_MAX_LENGTH}
        value={values.password}
        error={undefined}
        onChange={handleChange}
      />
    </AuthForm>
  )
}
