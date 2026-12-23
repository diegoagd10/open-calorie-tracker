import { Problem } from './api/models'
import { GENERIC_ERROR_MESSAGE } from './messages'

const MESSAGES: Record<Problem['code'], string> = {
  invalid_input: 'Check what you entered and try again.',
  signed_out: 'Sign in to continue.',
  not_found: 'This item no longer exists.',
  unexpected: GENERIC_ERROR_MESSAGE,
}

export class ApiFailure extends Error {
  override name = 'ApiFailure'
}

export const apiFailure = (data: Problem): Error => {
  const { code } = Problem.parse(data)
  if (code === 'signed_out') window.location.replace('/login')
  return new ApiFailure(MESSAGES[code])
}
