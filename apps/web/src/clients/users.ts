import type { RegisterInput } from '@open-calorie-tracker/shared'
import { post } from './http'

export const register = (input: RegisterInput, clientIp: string) =>
  post('/v1/register', input, clientIp)
