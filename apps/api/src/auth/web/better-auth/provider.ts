import type { ChangePasswordInput, LoginInput } from '@open-calorie-tracker/shared'
import type { Database } from '../../../db/database.js'
import type { UsersService } from '../../../users/users.service.js'
import type { WebProvider, WebSession } from '../web-provider.js'
import { type WebClient, webClient } from './client.js'
import { signIn } from './login.js'
import { changePassword } from './password.js'
import { registration } from './registration.js'
import { endSession, resolveSession } from './session.js'

export class BetterAuthWebProvider implements WebProvider {
  private readonly client: WebClient
  readonly signUp: WebProvider['signUp']

  constructor(database: Database, secret: string, accounts: UsersService) {
    this.client = webClient(database, secret)
    this.signUp = registration(this.client, accounts)
  }

  signIn(input: LoginInput) {
    return signIn(this.client, input)
  }

  resolve(credential: string) {
    return resolveSession(this.client, credential)
  }

  end({ credential }: WebSession) {
    return endSession(this.client, credential)
  }

  changePassword({ credential }: WebSession, input: ChangePasswordInput) {
    return changePassword(this.client, credential, input)
  }
}
