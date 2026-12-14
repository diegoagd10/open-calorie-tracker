import { InternalServerErrorException } from '@nestjs/common'
import { WEB_PREFIX, type WebSession } from '../web-provider.js'
import { type WebClient, webSession } from './client.js'

export const sessionHeaders = (credential: string): Headers | undefined => {
  if (!credential.startsWith(WEB_PREFIX)) return undefined
  const signed = credential.slice(WEB_PREFIX.length)
  return signed ? new Headers({ Authorization: `Bearer ${signed}` }) : undefined
}

export const resolveSession = async (
  client: WebClient,
  credential: string,
): Promise<WebSession | null> => {
  const headers = sessionHeaders(credential)
  if (!headers) return null
  try {
    const current = await client.getSession({ headers })
    if (!current || current.session.expiresAt.getTime() <= Date.now()) return null
    return webSession(current.user.id, credential)
  } catch {
    throw new InternalServerErrorException()
  }
}

export const endSession = async (client: WebClient, credential: string): Promise<void> => {
  const headers = sessionHeaders(credential)
  if (!headers) return
  try {
    await client.signOut({ headers })
  } catch {
    throw new InternalServerErrorException()
  }
  if (await resolveSession(client, credential)) throw new InternalServerErrorException()
}
