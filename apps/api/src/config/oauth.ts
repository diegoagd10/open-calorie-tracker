import { z } from 'zod'

const mode = z.enum(['off', 'read', 'append', 'granular'])
const origin = z.string().refine((url) => {
  const value = URL.parse(url)
  return value?.protocol === 'https:' && value.origin === url
})
const secret = z.string().min(32).regex(/^\S+$/)

export type IssuerConfig = {
  mode: Exclude<z.infer<typeof mode>, 'off'>
  origin: string
  issuerSecret: string
  tokenHashKey: string
}

export const readerCredentials = z.strictObject({
  readerId: z.string().regex(/^oct_reader_[A-Za-z0-9_-]{43}$/),
  readerSecret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
})
export type ReaderCredentials = z.infer<typeof readerCredentials>
export type OAuthConfig = IssuerConfig & ReaderCredentials

export const issuerConfig = (env: NodeJS.ProcessEnv, mode: IssuerConfig['mode']): IssuerConfig => {
  const issuerSecret = secret.parse(env['OCT_ISSUER_SECRET'])
  const tokenHashKey = secret.parse(env['OCT_TOKEN_HASH_KEY'])
  const existing = [env['JWT_SECRET'], env['API_KEY_SECRET'], env['OCT_WEB_SECRET']]
  const reader = env['OCT_READER_SECRET']
  if (reader && existing.includes(reader)) throw new Error('OAuth requires independent secrets')
  existing.push(reader)
  if (
    issuerSecret === tokenHashKey ||
    existing.includes(issuerSecret) ||
    existing.includes(tokenHashKey)
  )
    throw new Error('OAuth requires independent secrets')
  return { mode, origin: origin.parse(env['OCT_PUBLIC_API_ORIGIN']), issuerSecret, tokenHashKey }
}

export const oauthConfig = (env: NodeJS.ProcessEnv): OAuthConfig | undefined => {
  const selected = mode.parse(env['OCT_MCP_OAUTH'] ?? 'off')
  if (selected === 'off') return undefined
  return {
    ...issuerConfig(env, selected),
    ...readerCredentials.parse({
      readerId: env['OCT_READER_ID'],
      readerSecret: env['OCT_READER_SECRET'],
    }),
  }
}
