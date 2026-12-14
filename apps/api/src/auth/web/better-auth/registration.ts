import { ConflictException, InternalServerErrorException } from '@nestjs/common'
import type { RegisterInput } from '@open-calorie-tracker/shared'
import { type UsersService, normalizeUsername } from '../../../users/users.service.js'
import type { WebSession } from '../web-provider.js'
import { type WebClient, issuedSession } from './client.js'

const registering = new WeakSet<UsersService>()
const exists = () => new ConflictException('An account already exists')

export const registration =
  (client: WebClient, accounts: UsersService) =>
  async ({ username, password }: RegisterInput): Promise<WebSession> => {
    if (registering.has(accounts)) throw exists()
    registering.add(accounts)
    try {
      if (await accounts.hasAny()) throw exists()
      const name = normalizeUsername(username)
      return issuedSession(
        await client.signUpEmail({
          body: { name, username: name, email: 'owner@oct.invalid', password },
          returnHeaders: true,
        }),
      )
    } catch (error) {
      if (error instanceof ConflictException) throw error
      throw new InternalServerErrorException()
    } finally {
      registering.delete(accounts)
    }
  }
