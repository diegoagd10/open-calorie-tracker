import {
  ForbiddenException,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common'
import {
  type ChangePasswordInput,
  INCORRECT_CURRENT_PASSWORD_MESSAGE,
} from '@open-calorie-tracker/shared'
import { APIError } from 'better-auth/api'
import type { WebClient } from './client.js'
import { sessionHeaders } from './session.js'

export const changePassword = async (
  client: WebClient,
  credential: string,
  { currentPassword, newPassword }: ChangePasswordInput,
): Promise<void> => {
  const headers = sessionHeaders(credential)
  if (!headers) throw new UnauthorizedException()
  try {
    await client.changePassword({
      headers,
      body: { currentPassword, newPassword, revokeOtherSessions: false },
    })
  } catch (error) {
    if (error instanceof APIError) {
      if (error.body?.code === 'INVALID_PASSWORD')
        throw new ForbiddenException(INCORRECT_CURRENT_PASSWORD_MESSAGE)
      if (error.statusCode === 401) throw new UnauthorizedException()
    }
    throw new InternalServerErrorException()
  }
}
