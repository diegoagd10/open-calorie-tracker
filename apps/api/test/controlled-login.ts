import type { LoginInput } from '@open-calorie-tracker/shared'
import { APIError } from 'better-auth/api'

export const controlledLogin = (verify: (password: string) => Promise<boolean>) => ({
  signInUsername: async ({ body }: { body: LoginInput }) => {
    if (!(await verify(body.password)))
      throw new APIError('UNAUTHORIZED', { code: 'INVALID_USERNAME_OR_PASSWORD' })
    const headers: Headers = new Headers({ 'set-auth-token': 'signed' })
    return {
      headers,
      response: { user: { id: '1' }, token: 'raw' },
    }
  },
})
