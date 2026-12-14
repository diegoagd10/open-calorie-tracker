# Laboratorio de decisiones

[Plan](README.md) · [Contrato de autenticación](../../adr/0005-authentication-and-authorization.md) · [Protocolo](oauth.md)

Base `40d1aafc374dc5972945983b51b312645a1a82a1`, Node 26.14.0, SQLite temporal y Better Auth 1.7.30. Estos prototipos son desechables. No abren puertos, no reciben datos de usuarios ni configuran una conexión comercial. Los dos bloques al final reproducen las decisiones principales.

## Qué cambió después de probar

| Pregunta                                                                       | Observación en el ensayo                                                                                                                                                                                                                                    | Decisión                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ¿Basta usar Better Auth para emitir una sesión después de validar manualmente? | Tanto esa variante como `signInUsername` pudieron leer la misma cuenta. La primera conserva dos pasos manuales. Los límites predeterminados del plugin rechazaron nombres de 1 y 32 con 422.                                                                | Usar el plugin con los límites de OCT. Las vistas necesitan incluso las columnas opcionales de proveedor y la tabla de verificación para pasar la validación de Drizzle. |
| ¿Qué credencial recibe Next?                                                   | El token crudo no resolvió sesión con firma obligatoria. El valor de `set-auth-token` resolvió la cuenta, y dejó de hacerlo tras logout.                                                                                                                    | Cookie opaca. La API verifica, Next transporta.                                                                                                                          |
| ¿Qué invalida una sesión al volver al manual?                                  | En el ensayo Nest → vistas → Nest, la nueva contraseña funcionó y la anterior devolvió 401. Persistieron agua, clave y JWT de API. El JWT web original sin época también obtuvo 200.                                                                        | Añadir época solo a web y probar ida y vuelta.                                                                                                                           |
| ¿Puede el emisor funcionar en ambos modos?                                     | Con los dos autenticadores, la consulta firmada llegó a consentimiento y a código, o a `access_denied`. Una acción con ruta y `metadata.scope='server'` admitió POST directo. La acción `serverOnly` sin ruta devolvió 404 por HTTP.                        | Un emisor en proceso, identidad verificada por OCT y cookie técnica solo en memoria.                                                                                     |
| ¿Sirve `none` para los dos clientes?                                           | Las dos URL CIMD y las claves públicas de ChatGPT devolvieron 200 mediante el transporte de Node. En el SDK, Claude completó el canje con `none`. ChatGPT devolvió `invalid_client` con `none` y completó canje y refresh con una aserción RS256 sintética. | Conservar el método de cada perfil. Ambos redujeron permisos a lectura más `offline_access`.                                                                             |
| ¿Basta borrar consentimiento o verificar un JWT sin consultar la base?         | Tras borrar consentimiento se pudo renovar. Un token de acceso ya expedido seguía activo. Un canje tardío puede competir con la desconexión.                                                                                                                | Introspección de token opaco y vínculo vigente por sujeto irrepetible. Sustitución condicional durante el primer canje válido.                                           |
| ¿Qué sucede al recuperar una copia antigua?                                    | En procesos separados, dos dueños y dos clientes, revocar por par rechazó acceso, refresh y código pendiente. Restaurar la copia con el mismo secreto reactivó el acceso. Una clave HMAC externa nueva y la purga impidieron reutilizarlo.                  | Bloqueo de recuperación antes de restaurar y autorización nueva.                                                                                                         |
| ¿Sirve la creación actual de porción y comida en dos operaciones?              | Con las migraciones de OCT y dos conexiones libSQL, dos transacciones de escritura con esperas intermedias produjeron `SQLITE_BUSY`. El lote condicional devolvió el mismo id en ambos envíos. Tras borrado y revocación conservó una única porción.        | Extender LogOnce al lote delegado. El prototipo SQL no sustituye las pruebas del servicio.                                                                               |

La comparación favoreció integrar el emisor por continuidad de cuenta y despliegue. Del diseño con emisor separado se conservan el aislamiento del login, introspección y la protección de recuperación. Un emisor con otra base exigiría coordinar dos copias al revocar. La propuesta requiere verificar las migraciones completas y los cambios del SDK antes de cada actualización.

## Reproducción local

Ejecutar desde la raíz del checkout del PR en Bash. La instalación usa un directorio temporal. El primer ejemplo usa la migración real de usuarios y el Argon2id de OCT. El segundo usa el migrador del SDK solo en memoria, perfiles CIMD reducidos a los campos de interés, claves generadas en local, un propietario simulado y una tabla mínima de enlaces. Ningún redirect sale del proceso. El SQL que modifica tablas internas es un control experimental específico de la versión.

````bash
set -eu
lab=$(mktemp -d)
cp apps/api/src/auth/password.ts apps/api/drizzle/0000_create_users.sql "$lab/"
awk '/^```js$/ { n++; inside=1; next } /^```$/ { inside=0 } inside { print > (dir "/" n ".mjs") }' dir="$lab" docs/plans/auth/lab.md
(
  cd "$lab"
  printf '%s\n' '{"type":"module","private":true}' > package.json
  npm install --ignore-scripts --no-fund --no-audit \
    better-auth@1.7.30 @better-auth/oauth-provider@1.7.30 @better-auth/mcp@1.7.30 \
    @better-auth/cimd@1.7.30 zod@4.6.7 jose@6.3.1 @better-auth/drizzle-adapter@1.7.30 \
    drizzle-orm@0.45.4 @libsql/client@0.18.0
  node 1.mjs
  node 2.mjs
)
````

Deben aparecer `Web OK`, `Claude OK` y `ChatGPT OK` con `meals:read offline_access` en los dos casos. Un assert fallido interrumpe la ejecución. Para reproducir el fallo de interoperabilidad, en la copia temporal hacer que `extra` sea `{}` para ambos clientes. El segundo canje debe fallar con `client registered for private_key_jwt cannot use none`.

Siguen pendientes la integración de los adaptadores con las migraciones completas de Nest, los límites y errores detrás del proxy, las carreras reales bajo carga, CSRF y la [matriz alojada](checks.md). Los marcadores OK describen el perfil simulado. No certifican una conexión con los productos.

### 1. Credenciales de OCT en Better Auth

```js
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core'
import { betterAuth } from 'better-auth'
import { bearer, username } from 'better-auth/plugins'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { hashPassword, verifyPassword } from './password.ts'

const db = createClient({ url: ':memory:' })
const key = () => randomBytes(32).toString('hex')
const password = key(),
  next = key()
const dates = () => ({
  createdAt: integer({ mode: 'timestamp_ms' }),
  updatedAt: integer({ mode: 'timestamp_ms' }),
})
const schema = {
  user: sqliteTable('ba_user', {
    id: text(),
    username: text(),
    displayUsername: text(),
    name: text(),
    email: text(),
    emailVerified: integer({ mode: 'boolean' }),
    image: text(),
    ...dates(),
  }),
  account: sqliteTable('ba_account', {
    id: text(),
    userId: text(),
    accountId: text(),
    providerId: text(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    scope: text(),
    accessTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    ...dates(),
  }),
  verification: sqliteTable('ba_verification', {
    id: text().primaryKey(),
    identifier: text(),
    value: text(),
    expiresAt: integer({ mode: 'timestamp_ms' }),
    ...dates(),
  }),
  session: sqliteTable('ba_session', {
    id: text().primaryKey(),
    userId: text(),
    token: text(),
    epoch: integer(),
    expiresAt: integer({ mode: 'timestamp_ms' }),
    ipAddress: text(),
    userAgent: text(),
    ...dates(),
  }),
}
await db.executeMultiple(
  readFileSync('0000_create_users.sql', 'utf8') +
    `
CREATE VIEW ba_user AS SELECT CAST(id AS TEXT) id, username, username displayUsername, username name,
 'oct-'||id||'@oct.invalid' email, 0 emailVerified, null image, 0 createdAt, 0 updatedAt FROM users;
CREATE VIEW ba_account AS SELECT CAST(id AS TEXT) id, CAST(id AS TEXT) userId, CAST(id AS TEXT) accountId,
 'credential' providerId, password_hash password, null accessToken, null refreshToken, null idToken,
 null scope, null accessTokenExpiresAt, null refreshTokenExpiresAt, 0 createdAt, 0 updatedAt FROM users;
CREATE TABLE ba_verification(id TEXT PRIMARY KEY, identifier TEXT, value TEXT, expiresAt INTEGER,
 createdAt INTEGER, updatedAt INTEGER);
CREATE TABLE ba_session(id TEXT PRIMARY KEY, userId TEXT REFERENCES users(id), token TEXT UNIQUE, epoch INTEGER,
 expiresAt INTEGER, ipAddress TEXT, userAgent TEXT, createdAt INTEGER, updatedAt INTEGER);`,
)
const stored = await hashPassword(password)
await db.execute({
  sql: 'INSERT INTO users VALUES (41,?,?),(93,?,?)',
  args: ['a', stored, 'd'.repeat(32), stored],
})
const api = betterAuth({
  baseURL: 'https://oct.invalid',
  secret: key(),
  logger: { disabled: true },
  database: drizzleAdapter(drizzle(db, { schema }), { provider: 'sqlite', schema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(password, hash),
    },
  },
  session: {
    expiresIn: 2592000,
    disableSessionRefresh: true,
    cookieCache: { enabled: false },
    additionalFields: { epoch: { type: 'number', defaultValue: 1, input: false } },
  },
  plugins: [
    bearer({ requireSignature: true }),
    username({
      minUsernameLength: 1,
      maxUsernameLength: 32,
      usernameValidator: (n) => /^[a-zA-Z0-9]+$/.test(n),
    }),
  ],
}).api
const login = (username, password) =>
  api.signInUsername({ body: { username, password }, returnHeaders: true })
for (const [name, id] of [
  ['A', '41'],
  ['D'.repeat(32), '93'],
]) {
  const { headers, response } = await login(name, password)
  const auth = (token) => ({ headers: new Headers({ Authorization: 'Bearer ' + token }) })
  const signed = auth(headers.get('set-auth-token'))
  assert(!(await api.getSession(auth(response.token))))
  const session = await api.getSession(signed)
  assert.equal(session.user.id, id)
  assert.equal(session.session.epoch, 1)
  await api.verifyPassword({ ...signed, body: { password } })
  const changed = await db.execute({
    sql: 'UPDATE users SET password_hash=? WHERE id=? AND password_hash=? RETURNING password_hash',
    args: [await hashPassword(next), id, stored],
  })
  assert(await verifyPassword(next, changed.rows[0].password_hash))
  await api.signOut(signed)
  assert(!(await api.getSession(signed)))
  await assert.rejects(login(name, password), (e) => e.statusCode === 401)
  assert.equal((await login(name, next)).response.user.id, id)
}
db.close()
console.log('Web OK')
```

### 2. PKCE, reducción de permisos y desconexión

```js
import { createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { verifyOAuthQueryParams } from '@better-auth/oauth-provider'
import { z } from 'zod'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { mcp } from '@better-auth/mcp'
import { cimd } from '@better-auth/cimd'

const key = () => randomBytes(32).toString('base64url')
const origin = 'https://oct.invalid',
  resource = origin + '/mcp',
  issuer = origin + '/api/auth'
const scope = 'meals:read offline_access'
const docs = [
  {
    client_id: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
    client_name: 'Claude',
    client_uri: 'https://claude.ai',
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    token_endpoint_auth_method: 'none',
  },
  {
    client_id: 'https://chatgpt.com/oauth/client.json',
    client_name: 'ChatGPT',
    client_uri: 'https://chatgpt.com/',
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    token_endpoint_auth_signing_alg: 'RS256',
    jwks_uri: 'https://chatgpt.com/oauth/jwks.json',
  },
].map((d) => ({
  ...d,
  grant_types: [
    'authorization_code',
    'refresh_token',
    'urn:ietf:params:oauth:grant-type:jwt-bearer',
  ],
  response_types: ['code'],
}))
const { publicKey, privateKey } = await generateKeyPair('RS256')
const jwks = {
  keys: [{ ...(await exportJWK(publicKey)), kid: 'fixture', alg: 'RS256', use: 'sig' }],
}
const database = new DatabaseSync(':memory:')
const bootstrap = key()
const options = {
  database,
  baseURL: origin,
  secret: key(),
  logger: { disabled: true },
  session: { expiresIn: 300, disableSessionRefresh: true },
  plugins: [
    {
      id: 'oct',
      endpoints: {
        resume: createAuthEndpoint.serverOnly(
          {
            method: 'POST',
            body: z.object({ oauth_query: z.string() }),
          },
          async (ctx) => {
            const adapter = ctx.context.internalAdapter
            const user = await adapter.createUser({
              name: 'connection',
              email: key() + '@oct.invalid',
              emailVerified: false,
            })
            const session = await adapter.createSession(user.id)
            await setSessionCookie(ctx, { user, session })
            return ctx.json({ ok: true })
          },
        ),
      },
    },
    mcp({
      resource,
      allowDynamicClientRegistration: true,
      validateInitialAccessToken: ({ initialAccessToken: t }) => (t === bootstrap ? {} : false),
      disableJwtPlugin: true,
      refreshTokenReuseInterval: 0,
      loginPage: '/login',
      consentPage: '/consent',
      scopes: [...scope.split(' '), 'meals:append'],
      advertisedMetadata: { token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'] },
      grantTypes: ['authorization_code', 'refresh_token'],
    }),
    cimd({
      metadataProfile: 'mcp-2026-07-28',
      isMetadataDocumentUrlAllowed: (id) => docs.some((d) => d.client_id === id),
      fetchClientMetadataResource: async (url) => {
        if (String(url) === docs[1].jwks_uri) return Response.json(jwks)
        const d = docs.find((d) => d.client_id === String(url))
        assert(d)
        return Response.json(d)
      },
    }),
  ],
}
await (await getMigrations(options)).runMigrations()
const auth = betterAuth(options)
const reader = await auth.api.registerOAuthClient({
  headers: new Headers({ Authorization: 'Bearer ' + bootstrap }),
  body: {
    client_name: 'MCP',
    application_type: 'web',
    redirect_uris: ['https://oct.invalid/local'],
    token_endpoint_auth_method: 'client_secret_post',
    grant_types: ['authorization_code'],
    scope: 'meals:read',
  },
})
const request = async (path, body) =>
  auth.handler(
    new Request(issuer + '/oauth2/' + path, {
      headers: { accept: 'application/json' },
      method: body ? 'POST' : 'GET',
      body: body && new URLSearchParams(body),
    }),
  )
for (const {
  client_id,
  redirect_uris: [redirect_uri],
  client_name,
} of docs) {
  const state = key(),
    code_verifier = key()
  const params = new URLSearchParams({
    client_id,
    redirect_uri,
    scope: scope + ' meals:append',
    state,
    resource,
    response_type: 'code',
    prompt: 'consent',
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(code_verifier).digest('base64url'),
  })
  const result = await (await request('authorize?' + params)).json()
  const oauth_query = new URL(result.url, origin).search.slice(1)
  assert(await verifyOAuthQueryParams(oauth_query, options.secret))
  const { response, headers } = await auth.api.resume({
    body: { oauth_query },
    headers: new Headers({ accept: 'application/json' }),
    returnHeaders: true,
  })
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
  assert(response.url.includes('/consent?'))
  const { user } = await auth.api.getSession({ headers: new Headers({ cookie }) })
  const { url } = await auth.api.oauth2Consent({
    body: { accept: true, scope, oauth_query: new URL(response.url, origin).search.slice(1) },
    headers: new Headers({ cookie, origin, accept: 'application/json' }),
  })
  const callback = new URL(url)
  assert.equal(callback.origin + callback.pathname, redirect_uri)
  assert.equal(callback.searchParams.get('iss'), issuer)
  assert.equal(callback.searchParams.get('state'), state)
  const code = callback.searchParams.get('code')
  assert(code)
  const exchange = {
    client_id,
    code,
    code_verifier,
    grant_type: 'authorization_code',
    redirect_uri,
    resource,
  }
  const send = async (fields) => {
    const extra =
      client_name === 'Claude'
        ? {}
        : {
            client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
            client_assertion: await new SignJWT({})
              .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
              .setIssuer(client_id)
              .setSubject(client_id)
              .setAudience(issuer + '/oauth2/token')
              .setIssuedAt()
              .setJti(key())
              .setExpirationTime('1m')
              .sign(privateKey),
          }
    return (await request('token', { ...fields, ...extra })).json()
  }
  database.exec(
    'CREATE TABLE IF NOT EXISTS links(sub TEXT UNIQUE, owner INTEGER, client TEXT, rev INTEGER, PRIMARY KEY(owner,client))',
  )
  database.prepare('INSERT INTO links VALUES(?,41,?,0)').run(key(), client_id)
  const current = () =>
    database.prepare('SELECT * FROM links WHERE owner=41 AND client=?').get(client_id)
  const replace = (rev, sub) =>
    database
      .prepare('UPDATE links SET sub=?,rev=rev+1 WHERE owner=41 AND client=? AND rev=?')
      .run(sub, client_id, rev).changes
  const pending = { rev: current().rev, sub: user.id }
  assert.notEqual(current().sub, pending.sub)
  const token = await send(exchange)
  assert(token.access_token, token.error_description)
  assert(token.refresh_token)
  const first = await (
    await request('introspect', {
      token: token.access_token,
      token_type_hint: 'access_token',
      client_id: reader.client_id,
      client_secret: reader.client_secret,
    })
  ).json()
  assert(
    first.active &&
      first.sub === pending.sub &&
      first.client_id === client_id &&
      first.aud === resource &&
      first.iss === issuer,
  )
  assert.equal(replace(pending.rev, first.sub), 1)
  assert.equal(replace(pending.rev, key()), 0)
  database.exec('UPDATE session SET expiresAt=0')
  const rotated = await send({
    client_id,
    grant_type: 'refresh_token',
    refresh_token: token.refresh_token,
    resource,
  })
  assert(
    rotated.refresh_token && rotated.refresh_token !== token.refresh_token,
    rotated.error_description,
  )
  const active = async (access) =>
    (
      await request('introspect', {
        token: access,
        token_type_hint: 'access_token',
        client_id: reader.client_id,
        client_secret: reader.client_secret,
      })
    ).json()
  const claims = await active(rotated.access_token)
  assert(claims.active)
  console.log('reduced', claims.scope)
  assert(!claims.scope.includes('meals:append'))
  assert.equal(claims.sub, user.id)
  assert.equal(claims.client_id, client_id)
  assert.equal(claims.aud, resource)
  assert.equal(claims.iss, issuer)
  const allowed = async (access) => {
    const c = await active(access)
    return (
      c.active &&
      !!database.prepare('SELECT 1 FROM links WHERE sub=? AND client=?').get(c.sub, c.client_id)
    )
  }
  assert(await allowed(rotated.access_token))
  database.prepare('DELETE FROM oauthConsent WHERE userId=? AND clientId=?').run(user.id, client_id)
  assert((await active(rotated.access_token)).active)
  const before = current().rev
  assert.equal(replace(before, null), 1)
  assert.equal(replace(before, key()), 0)
  const late = await send({
    client_id,
    grant_type: 'refresh_token',
    refresh_token: rotated.refresh_token,
    resource,
  })
  assert(late.access_token)
  assert.equal(replace(current().rev, key()), 1)
  assert(!(await allowed(late.access_token)))
  assert(!(await allowed(rotated.access_token)))
  for (const t of ['oauthAccessToken', 'oauthRefreshToken']) {
    database
      .prepare('UPDATE ' + t + ' SET revoked=? WHERE userId=? AND clientId=?')
      .run(Date.now(), user.id, client_id)
  }
  assert(!(await active(rotated.access_token)).active)
  const retry = await send({
    client_id,
    grant_type: 'refresh_token',
    refresh_token: late.refresh_token,
    resource,
  })
  assert.equal(retry.error, 'invalid_grant')
  const replay = await send(exchange)
  assert.equal(replay.error, 'invalid_grant')
  console.log(client_name, 'OK')
}
database.close()
```
