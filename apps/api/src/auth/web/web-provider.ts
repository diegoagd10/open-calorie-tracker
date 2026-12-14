import type { ChangePasswordInput, LoginInput, RegisterInput } from '@open-calorie-tracker/shared'
import type { WebActor } from '../policy/actors.js'

export const WEB_PREFIX = 'oct_web_'
export type WebSession = { actor: WebActor; credential: string; legacyUsername?: string }

export abstract class WebProvider {
  abstract signUp(input: RegisterInput): Promise<WebSession>
  abstract signIn(input: LoginInput): Promise<WebSession | null>
  abstract resolve(credential: string): Promise<WebSession | null>
  abstract changePassword(session: WebSession, input: ChangePasswordInput): Promise<void>
  abstract end(session: WebSession): Promise<void>
}
