import type { Auth } from 'better-auth'

export type AuthService = {
  handler: Auth['handler']
  api: Pick<Auth['api'], 'getSession'>
}
