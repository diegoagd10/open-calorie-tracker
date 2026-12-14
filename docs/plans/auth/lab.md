# Laboratorio de migración a Better Auth

[Plan](README.md) · [Arquitectura](../../adr/0005-authentication-and-authorization.md) · [OAuth](oauth.md) · [Criterios de aceptación](checks.md)

Base `40d1aafc374dc5972945983b51b312645a1a82a1`, Node 26.14.0, Better Auth 1.7.30, SQLite local y datos inventados. Nest escucha en un puerto efímero de loopback. Las contraseñas, secretos y claves de firma se generan para cada ejecución. El emisor usa SQLite en memoria y clientes simulados. No se contacta con cuentas de Claude, ChatGPT ni con una base real.

## Experimentos reproducibles

| Prueba                                                                                                                                                        | Resultado observado                                                                                                                                                                                                                      | Consecuencia                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Nest crea usuario, agua, clave y dos JWT. Drizzle falla tras eliminar la columna, vuelve a intentarlo y repite la migración después de cambiar la contraseña. | Al fallar siguieron intactos el hash y el diario de migraciones. Funcionó el login anterior. Al confirmar quedó una cuenta `credential` y desapareció `password_hash`. Tras repetir solo entró la contraseña nueva.                      | Un corte transaccional con el último hash. La recuperación posterior al commit debe entender Better Auth.         |
| Verificar un hash de OCT cuya contraseña incluye `Ａ` y probar la variante `A`.                                                                               | El scrypt predeterminado del SDK aceptó la forma normalizada. Argon2id conservó la distinción y verificó el hash original. El cambio nativo produjo otro Argon2id.                                                                       | Configurar la librería Argon2id en el SDK. Evita esperar un login para convertir cada cuenta.                     |
| Usuario desconocido y nombre con símbolo, token crudo y firmado, cambio concurrente, logout y reapertura.                                                     | Un hash por nombre ausente, 401 en ambos. Solo el token firmado resolvió sesión. En serie el segundo cambio recibió `INVALID_PASSWORD`. Cero sesiones tras salir.                                                                        | Validar el alfabeto al registrar, mantener el límite de OCT, ordenar por dueño y transportar la credencial opaca. |
| Alta nativa sobre base vacía con fallo de escritura y dos intentos simultáneos.                                                                               | Al fallar no quedó usuario, cuenta ni sesión. Con reserva hubo 201 y 409. Otra alta obtuvo 409.                                                                                                                                          | Transacción del adaptador y exclusión del primer registro.                                                        |
| Probar la ventana del JWT antiguo y usar los recursos de Nest con el esquema convertido.                                                                      | Fecha de corte persistente, cambio desde sesión temporal y JWT web vigente y luego caducado. JWT de API excluido de la ventana web. Misma agua y clave recuperable, nuevo canje de 600 s y 14 herramientas con clave o JWT. FK íntegras. | Separar la lectura temporal del JWT web del verificador permanente de API.                                        |
| Login nativo de la cuenta migrada, cierre de sesión temporal, dos flujos de código y PKCE con perfiles CIMD locales.                                          | Claude con `none` y ChatGPT con aserción RS256 completaron canje y renovación con `meals:read offline_access`. Eliminar solo consentimiento dejó tokens utilizables. El vínculo por sujeto permitió denegar el acceso.                   | Validar concesión e introspección en cada uso. Exigir prueba alojada independiente.                               |
| Importar el hash de una clave sintética en `@better-auth/api-key` y comparar con OCT.                                                                         | Verificó tras recodificar el hash y se pudo revocar. Listar u obtener omitió la clave, el id fue texto, `Home` y `HOME` coexistieron, el instante exacto de expiración se aceptó y tras el uso vencido desapareció de la lista.          | Mantener `ApiKeyAccess` y sus pruebas de copia, unicidad y vencimiento.                                           |

## Contrastes adicionales de diseño

Estas variantes se ensayaron por separado. Los tres bloques de abajo reproducen la solución elegida y la comparación de claves. Las demás observaciones se convierten en casos obligatorios de los PRs indicados.

- **P10–P13.** Tanto el enlace a una tabla de usuarios con UUID como compartir `users.id` conservaron los dueños. La variante directa abrió los ids 41 y 42 y evitó una segunda identidad y una consulta de traducción. Las vistas de solo lectura dejaron el alta y el cambio en OCT. Sin correo el alta del SDK falló con 400. Los límites predeterminados de username rechazaron nombres válidos de 1 y 32 caracteres. Se probaron ambos extremos con los límites de OCT.
- **P11–P12.** En carreras sin reserva se observó `SQLITE_BUSY` durante el alta y dos cambios aceptados con la misma contraseña previa. Con la reserva y la cola se obtuvieron los resultados de la tabla. El modelo es de una instancia.
- **P21–P23.** En el ensayo previo, los documentos públicos y las claves de ChatGPT respondieron 200. ChatGPT con `none` dio `invalid_client`. Una acción con ruta y `metadata.scope='server'` admitió POST directo. La acción `serverOnly` sin ruta dio 404. Comprobar de nuevo al fijar versión y antes de publicar el emisor.
- **P27–P29.** Dos escrituras libSQL separadas por esperas produjeron `SQLITE_BUSY`. Con un lote condicional, dos envíos compartieron id y tras borrar y revocar quedó una porción. En otra prueba restaurar una copia con la misma clave reactivó acceso revocado. La purga y la rotación del HMAC externo lo impidieron.

## Reproducción

Desde la raíz del PR, con Git, Bash, Node 26 y pnpm del repositorio. La copia temporal permite repetir el ensayo después de cambiar la aplicación. Requiere instalar dependencias y tener el objeto Git de la base. El directorio contiene solo datos de prueba. El script se detiene si falla una aserción.

````bash
set -eu
lab=$(mktemp -d)
mkdir "$lab/oct"
git archive 40d1aafc374dc5972945983b51b312645a1a82a1 | tar -x -C "$lab/oct"
awk '/^```js$/ { n++; inside=1; next } /^```$/ { inside=0 } inside { print > (dir "/" n ".mjs") }' dir="$lab" docs/plans/auth/lab.md
(
  cd "$lab/oct"
  pnpm install --frozen-lockfile --ignore-scripts
  pnpm --filter @open-calorie-tracker/shared build
  pnpm --filter api build
)
(
  cd "$lab"
  printf '%s\n' '{"type":"module","private":true}' > package.json
  npm install --ignore-scripts --no-fund --no-audit \
    better-auth@1.7.30 @better-auth/oauth-provider@1.7.30 @better-auth/mcp@1.7.30 \
    @better-auth/cimd@1.7.30 zod@4.6.7 jose@6.3.1 @better-auth/drizzle-adapter@1.7.30 \
    drizzle-orm@0.45.4 @libsql/client@0.18.0 @better-auth/api-key@1.7.30 @node-rs/argon2@2.0.2
  node 2.mjs "$lab/oct"
  node 3.mjs
)
````

`2.mjs` importa `1.mjs`. Se esperan las confirmaciones de migración, sesiones, REST, MCP y alta, dos mensajes `OK` de los clientes simulados y las diferencias del plugin. Una diferencia del plugin es aquí un resultado esperado.

**Alcance.** El laboratorio combina Nest de la base con llamadas directas al SDK sobre la misma base de prueba. El Nest antiguo solo ejercita rutas compatibles después del corte. El verificador temporal se prueba por separado. El SQL reducido, el emisor aislado y la modificación de tablas de prueba sirven para comprobar hipótesis. Faltan la integración completa del guard y Next, la instalación Docker, los índices y validaciones finales, el despliegue y recuperación reales y las cuatro pruebas alojadas. P14 debe demostrar el retorno al binario compatible antes de permitir P15.

### 1. Dueño, migración, alta, contraseña y continuidad de API

```js
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { text, integer, sqliteTable } from 'drizzle-orm/sqlite-core'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'
import { betterAuth } from 'better-auth'
import { username, bearer } from 'better-auth/plugins'
import { hashPassword as scrypt, verifyPassword as check } from 'better-auth/crypto'
import { hash, verify } from '@node-rs/argon2'
import { randomBytes } from 'node:crypto'

import assert from 'node:assert/strict'

const repo = process.argv[2]
const { createApp } = await import(repo + '/apps/api/dist/app.js')
const key = () => randomBytes(20).toString('hex')
const secret = key()
const legacy = 'Ａ' + key(),
  next = key()
let hashCount = 0
const password = {
  hash: (pw) => {
    hashCount++
    return hash(pw, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1, outputLen: 32 })
  },
  verify: ({ hash: phc, password: pw }) => verify(phc, pw),
}
const id = () => integer().primaryKey({ autoIncrement: true })
const time = () => integer({ mode: 'timestamp_ms' })
const dates = () => ({ createdAt: time(), updatedAt: time() })
const schema = {
  user: sqliteTable('users', {
    id: id(),
    username: text(),
    displayUsername: text(),
    name: text(),
    email: text(),
    emailVerified: integer({ mode: 'boolean' }),
    image: text(),
    ...dates(),
  }),
  session: sqliteTable('ba_session', {
    id: id(),
    token: text(),
    expiresAt: time(),
    userId: integer(),
    ipAddress: text(),
    userAgent: text(),
    ...dates(),
  }),
  account: sqliteTable('ba_account', {
    id: id(),
    accountId: text(),
    userId: integer(),
    providerId: text(),
    password: text(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: time(),
    refreshTokenExpiresAt: time(),
    scope: text(),
    ...dates(),
  }),
  verification: sqliteTable('ba_verification', {
    id: id(),
    identifier: text(),
    value: text(),
    expiresAt: time(),
    ...dates(),
  }),
}
const expand = `
ALTER TABLE users ADD COLUMN displayUsername text;
ALTER TABLE users ADD COLUMN name text;
ALTER TABLE users ADD COLUMN email text;
ALTER TABLE users ADD COLUMN emailVerified integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN image text;
ALTER TABLE users ADD COLUMN createdAt integer;
ALTER TABLE users ADD COLUMN updatedAt integer;
CREATE UNIQUE INDEX users_email ON users(email);
CREATE TABLE ba_session(id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, expiresAt INTEGER NOT NULL, userId INTEGER NOT NULL REFERENCES users(id), ipAddress TEXT, userAgent TEXT, createdAt INTEGER,updatedAt INTEGER);
CREATE TABLE ba_account(id INTEGER PRIMARY KEY AUTOINCREMENT, accountId TEXT NOT NULL, userId INTEGER NOT NULL REFERENCES users(id), providerId TEXT NOT NULL, password TEXT, accessToken TEXT, refreshToken TEXT, idToken TEXT, accessTokenExpiresAt INTEGER, refreshTokenExpiresAt INTEGER, scope TEXT, createdAt INTEGER, updatedAt INTEGER, UNIQUE(providerId,accountId));
CREATE TABLE ba_verification(id INTEGER PRIMARY KEY AUTOINCREMENT, identifier TEXT, value TEXT, expiresAt INTEGER, createdAt INTEGER,updatedAt INTEGER);
CREATE TABLE oct_cutover(id INTEGER PRIMARY KEY, cutoff INTEGER NOT NULL DEFAULT (unixepoch()));
`
const cutover = `
UPDATE users SET displayUsername=username,name=username,email='oct-'||id||'@oct.invalid',createdAt=unixepoch()*1000, updatedAt=unixepoch()*1000;
INSERT INTO ba_account(accountId,userId,providerId,password,createdAt,updatedAt) SELECT CAST(id AS TEXT),id,'credential',password_hash,createdAt,updatedAt FROM users;
ALTER TABLE users DROP COLUMN password_hash;
CREATE TRIGGER first_signup BEFORE INSERT ON users WHEN NEW.email='owner@oct.invalid' AND EXISTS(SELECT 1 FROM users) BEGIN SELECT RAISE(ABORT,'owner_exists'); END;
INSERT INTO oct_cutover(id) VALUES(1);
`
const one = async (db, sql, ...args) => (await db.execute({ sql, args })).rows[0]
const authFor = (db) =>
  betterAuth({
    baseURL: 'https://oct.invalid',
    secret,
    logger: { disabled: true },
    database: drizzleAdapter(drizzle(db, { schema }), {
      provider: 'sqlite',
      schema,
      transaction: true,
    }),
    advanced: { database: { generateId: 'serial' } },
    emailAndPassword: { enabled: true, password },
    session: { expiresIn: 2592000, disableSessionRefresh: true, cookieCache: { enabled: false } },
    plugins: [
      bearer({ requireSignature: true }),
      username({ minUsernameLength: 1, maxUsernameLength: 32, usernameValidator: () => true }),
    ],
  }).api
const url = 'file:' + process.cwd() + '/' + key() + '.sqlite'
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: url,
  JWT_SECRET: key(),
  JWT_ISSUER: 'api',
  JWT_AUDIENCE: 'web',
  API_KEY_SECRET: key(),
  TRUST_PROXY: 'false',
  OPEN_FOOD_FACTS_USER_AGENT: 'lab',
})
const app = await createApp()
await app.listen(0, '127.0.0.1')
const call = async (path, token, body) => {
  const r = await fetch((await app.getUrl()) + '/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(body),
  })
  assert(r.ok, path + ' ' + r.status)
  return r.json()
}
const db = createClient({ url })
try {
  const { accessToken: web } = await call('register', null, {
    username: 'A',
    password: legacy,
    confirmPassword: legacy,
  })
  const water = await call('water-entries', web, { amount: 8 })
  const { key: apiKey } = await call('settings/api-keys', web, {
    name: 'fixture',
    expiresIn: 'never',
  })
  const { accessToken: jwt } = await call('token', null, { apiKey })
  await db.executeMultiple(expand)
  const orig = (await one(db, 'SELECT password_hash FROM users')).password_hash
  assert(await verify(orig, legacy))
  assert(!(await verify(orig, legacy.normalize('NFKC'))))
  assert(await check({ password: legacy.normalize('NFKC'), hash: await scrypt(legacy) }))
  console.log('OCT Argon2id accepted, NFKC differs from scrypt')
  const login = async (api, name, pw) =>
    api.signInUsername({ body: { username: name, password: pw }, returnHeaders: true })
  const auth = (h) => new Headers({ authorization: 'Bearer ' + h.get('set-auth-token') })
  const { migrate } = await import('drizzle-orm/libsql/migrator')
  const { mkdirSync, writeFileSync } = await import('node:fs')
  const dir = process.cwd() + '/' + key()
  mkdirSync(dir + '/meta', { recursive: true })
  const created = (await one(db, 'SELECT max(created_at) AS stamp FROM __drizzle_migrations')).stamp
  const when = Number(created) + 1
  const meta = { entries: [{ idx: 0, tag: 'switch', breakpoints: true, when }] }
  writeFileSync(dir + '/meta/_journal.json', JSON.stringify(meta))
  const convert = async (fail) => {
    const statements = cutover.trim().split('\n')
    if (fail) statements.push('INSERT INTO oct_cutover(id) VALUES(1);')
    writeFileSync(dir + '/switch.sql', statements.join('\n--> statement-breakpoint\n'))
    await migrate(drizzle(db), { migrationsFolder: dir })
  }
  await assert.rejects(convert(true), (e) =>
    /UNIQUE constraint failed: oct_cutover.id/.test([e.message, e.cause?.message].join(' ')),
  )
  assert.equal((await one(db, 'SELECT count(*) n FROM oct_cutover')).n, 0)
  assert.equal((await one(db, 'SELECT count(*) n FROM ba_account')).n, 0)
  assert.equal(
    (await one(db, 'SELECT max(created_at) AS stamp FROM __drizzle_migrations')).stamp,
    created,
  )

  assert((await one(db, 'SELECT password_hash FROM users')).password_hash === orig)
  assert((await call('login', null, { username: 'a', password: legacy })).accessToken)
  await convert(false)
  const cutoff = (await one(db, 'SELECT cutoff FROM oct_cutover')).cutoff
  assert(Number.isSafeInteger(cutoff))
  await convert(false)
  assert.equal((await one(db, 'SELECT count(*) n FROM ba_account')).n, 1)
  assert(
    !(await db.execute('PRAGMA table_info(users)')).rows.some((x) => x.name === 'password_hash'),
  )
  const api = authFor(db)
  const start = hashCount
  for (const name of ['missing', '?'])
    await assert.rejects(login(api, name, legacy), (e) => e.statusCode === 401)
  assert.equal(hashCount - start, 2)
  const s = await login(api, 'A', legacy)
  const raw = new Headers({ authorization: 'Bearer ' + s.response.token })
  assert(!(await api.getSession({ headers: raw })))
  console.log('unknown names charged one hash each, raw token rejected')
  assert.equal(s.response.user.id, '1')
  assert((await one(db, 'SELECT password FROM ba_account')).password === orig)
  await assert.rejects(login(api, 'a', legacy.normalize('NFKC')), (e) => e.statusCode === 401)
  const headers = auth(s.headers)
  assert.equal((await api.getSession({ headers })).user.id, '1')
  const change = (old, pw) =>
    api.changePassword({
      headers,
      body: { currentPassword: old, newPassword: pw, revokeOtherSessions: false },
    })
  await assert.rejects(change(key(), next), (e) => e.body.code === 'INVALID_PASSWORD')
  let queue = Promise.resolve()
  const serialized = (previous, value) => {
    const task = queue.then(() => change(previous, value))
    queue = task.catch(() => {})
    return task
  }
  const [first, second] = await Promise.allSettled([
    serialized(legacy, next),
    serialized(legacy, key()),
  ])
  assert.equal(first.status, 'fulfilled')
  assert.equal(second.reason.body.code, 'INVALID_PASSWORD')
  console.log('serialized password changes: one winner')
  assert(
    /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/.test(
      (await one(db, 'SELECT password FROM ba_account')).password,
    ),
  )
  assert((await api.getSession({ headers })).user.id === '1')
  await api.signOut({ headers })
  assert(!(await api.getSession({ headers })))
  await assert.rejects(login(api, 'A', legacy), (e) => e.statusCode === 401)
  const updated = await login(authFor(db), 'A', next)
  assert.equal(updated.response.user.id, '1')
  await api.signOut({ headers: auth(updated.headers) })
  await convert(false)
  const repeated = await login(authFor(db), 'a', next)
  await api.signOut({ headers: auth(repeated.headers) })
  assert.equal((await one(db, 'SELECT count(*) n FROM ba_session')).n, 0)
  console.log('cutover, retry, native login, password change, logout OK')
  const { jwtVerify } = await import('jose')
  const reopened = createClient({ url })
  try {
    assert.equal((await one(reopened, 'SELECT cutoff FROM oct_cutover')).cutoff, cutoff)
  } finally {
    reopened.close()
  }
  const legacyWeb = async (token, now) => {
    const { payload: p } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.JWT_SECRET),
      {
        algorithms: ['HS256'],
        issuer: 'api',
        audience: 'web',
        currentDate: new Date(now * 1000),
      },
    )
    return (
      !('scope' in p) &&
      p.sub === '1' &&
      Number.isSafeInteger(p.iat) &&
      Number.isSafeInteger(p.exp) &&
      p.iat <= cutoff &&
      p.iat < p.exp &&
      p.exp <= p.iat + 2592000 &&
      now < cutoff + 2592000
    )
  }
  assert(await legacyWeb(web, cutoff))
  assert(!(await legacyWeb(jwt, cutoff)))
  await assert.rejects(legacyWeb(web, cutoff + 2592000), (e) => e.code === 'ERR_JWT_EXPIRED')
  const { username } = await one(db, 'SELECT username FROM users WHERE id=?', 1)
  const temp = await login(api, username, next)
  const tempHeaders = auth(temp.headers)
  try {
    assert.equal((await api.getSession({ headers: tempHeaders })).user.id, '1')
    await api.changePassword({
      headers: tempHeaders,
      body: { currentPassword: next, newPassword: legacy, revokeOtherSessions: false },
    })
  } finally {
    await api.signOut({ headers: tempHeaders })
  }
  assert.equal((await one(db, 'SELECT count(*) n FROM ba_session')).n, 0)
  await assert.rejects(login(api, username, next), (e) => e.statusCode === 401)
  const restore = await login(api, username, legacy)
  try {
    await api.changePassword({
      headers: auth(restore.headers),
      body: { currentPassword: legacy, newPassword: next, revokeOtherSessions: false },
    })
  } finally {
    await api.signOut({ headers: auth(restore.headers) })
  }
  console.log(
    'persistent cutoff, password via temporary session, API JWT excluded, expired session refused',
  )

  const read = 'water-entries/' + water.id
  assert.equal((await call(read, jwt)).amount, 8)
  assert.equal((await call(read, web)).amount, 8)
  assert((await call('settings/api-keys', web))[0].key === apiKey)
  assert.equal((await call('token', null, { apiKey })).expiresIn, 600)
  for (const token of [apiKey, jwt]) {
    const list = await call('mcp', token, {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: {},
    })
    assert.equal(list.result.tools.length, 14)
  }
  assert.equal((await db.execute('PRAGMA foreign_key_check')).rows.length, 0)
  console.log('OCT REST, API key, JWT, MCP and FK OK')
} finally {
  db.close()
  await app.close()
}
export async function authenticateOwner() {
  const client = createClient({ url })
  try {
    const api = authFor(client)
    const result = await api.signInUsername({
      body: { username: 'a', password: next },
      returnHeaders: true,
    })
    const headers = new Headers({ authorization: 'Bearer ' + result.headers.get('set-auth-token') })
    try {
      const session = await api.getSession({ headers })
      assert(session && session.user.id === '1')
      return Number(session.user.id)
    } finally {
      await api.signOut({ headers })
      assert(!(await api.getSession({ headers })))
    }
  } finally {
    client.close()
  }
}

const empty = createClient({ url: 'file:' + process.cwd() + '/' + key() + '.sqlite' })
try {
  const { readFileSync } = await import('node:fs')
  await empty.executeMultiple(
    readFileSync(repo + '/apps/api/drizzle/0000_create_users.sql', 'utf8') + expand + cutover,
  )
  const api = authFor(empty)
  let busy = false
  const register = async (name) => {
    assert(/^[a-zA-Z0-9]{1,32}$/.test(name))
    if (busy) return 409
    busy = true
    try {
      if (await one(empty, 'SELECT id FROM users LIMIT 1')) return 409
      const result = await api.signUpEmail({
        body: { username: name, name, email: 'owner@oct.invalid', password: next },
        returnHeaders: true,
      })
      const headers = new Headers({
        authorization: 'Bearer ' + result.headers.get('set-auth-token'),
      })
      assert.equal((await api.getSession({ headers })).user.id, result.response.user.id)
      return 201
    } finally {
      busy = false
    }
  }
  await empty.execute(
    "CREATE TRIGGER inject BEFORE INSERT ON ba_account BEGIN SELECT RAISE(ABORT,'fault'); END",
  )
  await assert.rejects(register('test'))
  for (const table of ['users', 'ba_account', 'ba_session'])
    assert.equal((await one(empty, 'SELECT count(*) n FROM ' + table)).n, 0)
  await empty.execute('DROP TRIGGER inject')
  assert.deepEqual(await Promise.all([register('D'.repeat(32)), register('B')]), [201, 409])
  assert.equal(await register('C'), 409)
  console.log('native setup rollback + 201/409 OK')
} finally {
  empty.close()
}
```

### 2. Consentimiento y PKCE con la cuenta migrada

```js
import { authenticateOwner } from './1.mjs'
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
  const owner = await authenticateOwner()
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
  database.prepare('INSERT INTO links VALUES(?,?,?,0)').run(key(), owner, client_id)
  const current = () =>
    database.prepare('SELECT * FROM links WHERE owner=? AND client=?').get(owner, client_id)
  const replace = (rev, sub) =>
    database
      .prepare('UPDATE links SET sub=?,rev=rev+1 WHERE owner=? AND client=? AND rev=?')
      .run(sub, owner, client_id, rev).changes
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
      database.prepare('SELECT owner FROM links WHERE sub=? AND client=?').get(c.sub, c.client_id)
        ?.owner === owner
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

### 3. Compatibilidad del plugin de claves

```js
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { betterAuth } from 'better-auth'
import { getMigrations } from 'better-auth/db/migration'
import { apiKey, defaultKeyHasher } from '@better-auth/api-key'

const db = new DatabaseSync(':memory:')
const random = () => randomBytes(32).toString('hex')
const options = {
  database: db,
  secret: random(),
  baseURL: 'https://oct.invalid',
  logger: { disabled: true },
  emailAndPassword: { enabled: true },
  plugins: [
    apiKey({
      defaultPrefix: 'oct_live_',
      defaultKeyLength: 32,
      maximumNameLength: 50,
      rateLimit: { enabled: false },
    }),
  ],
}
await (await getMigrations(options)).runMigrations()
const { api } = betterAuth(options)
const {
  response: { user },
  headers: h,
} = await api.signUpEmail({
  body: { name: 'Ana', email: 'ana@oct.invalid', password: random() },
  returnHeaders: true,
})
const headers = new Headers({
  cookie: h
    .getSetCookie()
    .map((s) => s.split(';')[0])
    .join('; '),
})
const create = (name) => api.createApiKey({ headers, body: { name, expiresIn: 86400 * 30 } })
const list = async () => (await api.listApiKeys({ headers, query: {} })).apiKeys
const verify = (key) => api.verifyApiKey({ body: { key } })
const remove = (keyId) => api.deleteApiKey({ headers, body: { keyId } })
const created = await create('Home')
assert(/^oct_live_[A-Za-z0-9]{32}$/.test(created.key))
assert((await verify(created.key)).valid)
const [listed] = await list()
assert.equal(listed.id, created.id)
assert(!('key' in listed))
assert(!('key' in (await api.getApiKey({ headers, query: { id: created.id } }))))
console.log(
  'PASS issue and validate. Full key in list/get: false. ID:',
  typeof listed.id,
  'lastRequest:',
  Boolean(listed.lastRequest),
)
const duplicate = await create('HOME')
assert.equal((await list()).length, 2)
console.log('DIFF same-owner case-insensitive duplicate accepted')
const legacy = 'oct_live_' + random().slice(0, 32)
assert(!(await verify(legacy)).valid)
const storedHash = createHash('sha256').update(legacy).digest('hex')
const imported = Buffer.from(storedHash, 'hex').toString('base64url')
assert(imported === (await defaultKeyHasher(legacy)))
db.prepare('UPDATE apikey SET key=? WHERE id=?').run(imported, created.id)
const resolved = await verify(legacy)
assert(resolved.valid && resolved.key.referenceId === user.id)
assert(!(await verify(created.key)).valid)
console.log(
  'PASS imported OCT SHA-256 hex as base64url. Correct owner and old placeholder invalid.',
)
await remove(created.id)
assert(!(await verify(legacy)).valid)
console.log('PASS revoke rejects imported key')
const now = Date.now
try {
  Date.now = () => duplicate.expiresAt.getTime()
  const boundary = await verify(duplicate.key)
  Date.now = () => duplicate.expiresAt.getTime() + 1
  const expired = await verify(duplicate.key)
  assert(boundary.valid)
  assert(!expired.valid)
  console.log('Expiry accepted at boundary:', boundary.valid, '1 ms later:', expired.valid)
} finally {
  Date.now = now
}
const retained = (await list()).some((k) => k.id === duplicate.id)
assert(!retained)
console.log('Expired key retained in list after attempted use:', retained)
db.close()
```
