import { mcp } from '@better-auth/mcp'
import { betterAuth, type BetterAuthOptions } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { jwt } from 'better-auth/plugins'
import { existsSync, linkSync, lstatSync, mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'

export const origin = 'http://127.0.0.1:5310'
export const resource = origin + '/v1/mcp'
export const callback = origin + '/callback'
export const read = 'daily-log:read'
export const email = 'owner@example.invalid'

export type GatewayConfig = {
  api: string
  key: string
  password: string
  secret: string
  directory: string
  redirect: string
}

function connection(path: string, { secret, redirect }: GatewayConfig) {
  const database = new DatabaseSync(path)
  const options = {
    database,
    baseURL: origin,
    secret,
    emailAndPassword: { enabled: true },
    disabledPaths: ['/token'],
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource,
        loginPage: '/login',
        consentPage: '/consent',
        scopes: [read, 'offline_access'],
        advertisedMetadata: { token_endpoint_auth_methods_supported: ['none'] },
        grantTypes: ['authorization_code', 'refresh_token'],
        refreshTokenReuseInterval: 0,
        validateRedirectUri: (uri, _registered, valid) => valid && uri === redirect,
      }),
    ],
  } satisfies BetterAuthOptions
  return { database, options }
}

function binding(config: GatewayConfig, userId: string, clientId: string) {
  const { api, key, secret, redirect } = config
  return JSON.stringify([origin, api, key, secret, redirect, userId, clientId])
}

async function provision(path: string, config: GatewayConfig) {
  const { redirect, password } = config
  using scratch = mkdtempDisposableSync(join(config.directory, '.init-'))
  const fresh = join(scratch.path, 'gateway.db')
  const { database, options } = connection(fresh, config)
  try {
    await (await getMigrations(options)).runMigrations()
    const auth = betterAuth(options)
    const {
      response: { user },
      headers,
    } = await auth.api.signUpEmail({
      returnHeaders: true,
      body: { email, password, name: 'Gateway owner' },
    })
    const sessionHeaders = {
      cookie: headers
        .getSetCookie()
        .map((line) => line.split(';')[0])
        .join('; '),
    }
    const client = await auth.api.createOAuthClient({
      headers: sessionHeaders,
      body: {
        client_name: 'Local MCP client',
        redirect_uris: [redirect],
        application_type: redirect === callback ? 'native' : 'web',
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        scope: read + ' offline_access',
      },
    })
    await auth.api.signOut({ headers: sessionHeaders })
    database.exec(`CREATE TABLE gatewayBinding (
      singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
      userId TEXT NOT NULL REFERENCES user(id),
      clientId TEXT NOT NULL REFERENCES oauthClient(clientId),
      proof TEXT NOT NULL
    ) STRICT; PRAGMA user_version=1`)
    const proof = await (
      await auth.$context
    ).password.hash(binding(config, user.id, client.client_id))
    database
      .prepare('INSERT INTO gatewayBinding VALUES (1, ?, ?, ?)')
      .run(user.id, client.client_id, proof)
  } finally {
    database.close()
  }
  linkSync(fresh, path)
}

export async function identity(config: GatewayConfig) {
  const { directory, password } = config
  mkdirSync(directory, { mode: 0o700, recursive: true })
  const dir = lstatSync(directory)
  if (!dir.isDirectory() || dir.mode & 0o077 || dir.uid !== process.getuid?.())
    throw new Error('Use a private data directory owned by this account')
  const path = join(directory, 'gateway.db')
  if (!existsSync(path)) await provision(path, config)
  const file = lstatSync(path)
  if (!file.isFile() || file.mode & 0o077 || file.uid !== dir.uid)
    throw new Error('Use a private gateway.db file')
  const { database, options } = connection(path, config)
  try {
    const row = database
      .prepare(`SELECT b.userId, b.clientId, b.proof, a.password
    FROM gatewayBinding b
    JOIN user u ON u.id=b.userId
    JOIN account a ON a.userId=u.id AND a.providerId='credential'
    JOIN oauthClient c ON c.clientId=b.clientId AND c.userId=u.id
    WHERE u.email=? AND b.singleton=1 AND coalesce(c.disabled,0)=0`)
      .get(email)
    const {
      userId,
      clientId,
      proof,
      password: hash,
    } = z
      .object({
        userId: z.string(),
        clientId: z.string(),
        proof: z.string(),
        password: z.string(),
      })
      .parse(row)
    if (database.prepare('PRAGMA user_version').get()?.['user_version'] !== 1)
      throw new Error('Unsupported gateway schema')
    const auth = betterAuth(options)
    const verifier = (await auth.$context).password
    if (!(await verifier.verify({ hash: proof, password: binding(config, userId, clientId) })))
      throw new Error('Gateway binding mismatch')
    if (!(await verifier.verify({ hash, password }))) throw new Error('Gateway password mismatch')
    return { database, auth, userId, clientId }
  } catch (error) {
    database.close()
    throw error
  }
}
