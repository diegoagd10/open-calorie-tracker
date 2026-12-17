import { BadRequestException } from '@nestjs/common'
import { API_KEY_EXPIRES_IN, type ApiKeyExpiresIn } from '@open-calorie-tracker/shared'
import type { Request, Response } from 'express'
import { createHmac, timingSafeEqual } from 'node:crypto'

const NAME = '__Host-oct-connect'
const MAX_AGE = 300
const invalid = (): never => {
  throw new BadRequestException()
}

export const intentNonce = (req: Request) => {
  const cookies = (req.headers.cookie ?? '')
    .split(';')
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith(NAME + '='))
  const nonce = cookies[0]?.slice(NAME.length + 1)
  if (cookies.length !== 1 || !nonce || !/^[-_a-zA-Z0-9]{43}$/.test(nonce)) return invalid()
  return nonce
}

const write = (res: Response, nonce: string, seconds: number) => {
  res.set(
    'Set-Cookie',
    NAME + '=' + nonce + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + seconds,
  )
}

export const setIntent = (res: Response, nonce: string, expiresAt: number) => {
  const remaining = Math.ceil((expiresAt - Date.now()) / 1000)
  if (remaining < 1) return invalid()
  write(res, nonce, Math.min(MAX_AGE, remaining))
}

export const clearIntent = (res: Response) => write(res, '', 0)

export const csrf = (key: string, nonce: string) =>
  createHmac('sha256', key).update('oct-connect\0').update(nonce).digest('base64url')

export const readDecision = (
  params: URLSearchParams,
  key: string,
  nonce: string,
  requested: readonly string[],
) => {
  const supplied = Buffer.from(params.get('csrf') ?? '')
  const expected = Buffer.from(csrf(key, nonce))
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return invalid()
  const decision = params.get('decision')
  if (decision === 'deny') return { accept: false } as const
  if (decision !== 'allow') return invalid()
  const lifetime = params.get('lifetime') ?? ''
  if (!(API_KEY_EXPIRES_IN as readonly string[]).includes(lifetime)) return invalid()
  const scopes = requested.includes('meals:read') ? ['meals:read'] : []
  for (const [name, value] of params) {
    if (name.startsWith('mcp:') && value === 'yes') scopes.push(name)
  }
  if (params.get('append') === 'yes') scopes.push('meals:append')
  if (params.get('offline') === 'yes') scopes.push('offline_access')
  return {
    accept: true,
    username: params.get('username') ?? '',
    password: params.get('password') ?? '',
    scopes,
    lifetime: lifetime as ApiKeyExpiresIn,
  } as const
}
