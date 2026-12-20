'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type FormEvent, type ReactNode, useState } from 'react'
import { GENERIC_ERROR_MESSAGE } from '../../../../_shared/messages'
import { AuthForm } from '../../../_shared/auth-form'
import {
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  passwordInput,
  passwordProblem,
  usernameInput,
} from '../../../_shared/credentials'
import { Field } from '../../../_shared/field'
import { register } from './actions'

type Values = { username: string; password: string; confirmPassword: string }
type FieldName = keyof Values

const INPUTS: Record<FieldName, (value: string) => string> = {
  username: usernameInput,
  password: passwordInput,
  confirmPassword: passwordInput,
}

const ERROR_MESSAGES: Record<number, ReactNode> = {
  409: (
    <>
      An account already exists.{' '}
      <Link prefetch={false} href="/login">
        Log in instead
      </Link>
    </>
  ),
}

const fieldErrors = ({ password, confirmPassword }: Values): Partial<Record<FieldName, string>> => {
  const problem = passwordProblem(password)
  if (problem !== undefined) return { password: problem }
  if (password !== confirmPassword) return { confirmPassword: 'Passwords do not match' }
  return {}
}

export function RegistrationForm() {
  const router = useRouter()
  const [values, setValues] = useState<Values>({ username: '', password: '', confirmPassword: '' })
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})
  const [error, setError] = useState<ReactNode>()
  const [pending, setPending] = useState(false)

  const canSubmit = Object.values(values).every((value) => value !== '') && !pending

  const handleChange = (name: FieldName, value: string) => {
    setValues((current) => ({ ...current, [name]: INPUTS[name](value) }))
    setErrors((current) => ({ ...current, [name]: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!canSubmit) return
    setError(undefined)
    const problems = fieldErrors(values)
    setErrors(problems)
    if (Object.keys(problems).length > 0) return

    setPending(true)
    try {
      const result = await register({ username: values.username, password: values.password })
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
      title="Create account"
      description="Set up the account you will use to track your calories."
      submitLabel="Create account"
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
        error={errors.username}
        onChange={handleChange}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        value={values.password}
        error={errors.password}
        onChange={handleChange}
      />
      <Field
        label="Confirm password"
        name="confirmPassword"
        type="password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        value={values.confirmPassword}
        error={errors.confirmPassword}
        onChange={handleChange}
      />
    </AuthForm>
  )
}
