import { webAccounts, webSessions, users, webVerifications } from '../../../db/schema.js'

export const webSchema = {
  user: users,
  account: webAccounts,
  session: webSessions,
  verification: webVerifications,
}
