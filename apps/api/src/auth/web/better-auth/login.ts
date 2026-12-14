import { InternalServerErrorException } from '@nestjs/common'
import type { LoginInput } from '@open-calorie-tracker/shared'
import { APIError } from 'better-auth/api'
import type { WebSession } from '../web-provider.js'
import { type WebClient, issuedSession } from './client.js'

export const signIn = async (client: WebClient, input: LoginInput): Promise<WebSession | null> => {
  try {
    return issuedSession(await client.signInUsername({ body: input, returnHeaders: true }))
  } catch (error) {
    if (
      error instanceof APIError &&
      error.statusCode === 401 &&
      error.body?.code === 'INVALID_USERNAME_OR_PASSWORD'
    )
      return null
    throw new InternalServerErrorException()
  }
}
