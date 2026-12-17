import { bearer, send } from './http'

const CONNECTIONS = '/v1/settings/connections'

export const fetchConnections = (token: string) =>
  send('GET', CONNECTIONS, { headers: bearer(token) })

export const fetchAccess = (token: string) =>
  send('GET', `${CONNECTIONS}/tools`, { headers: bearer(token) })

export const disconnect = (token: string, grantId: string) =>
  send('DELETE', `${CONNECTIONS}/${encodeURIComponent(grantId)}`, { headers: bearer(token) })

export const changeTools = (token: string, grantId: string, body: unknown) =>
  send('PATCH', `${CONNECTIONS}/${encodeURIComponent(grantId)}`, { body, headers: bearer(token) })
