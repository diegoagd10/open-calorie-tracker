import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { user } from '../app/_shared/_lib/schema.ts'
import { BuiltRoutes } from './built-routes.model.ts'

const PORT = 3203
const ORIGIN = `http://localhost:${PORT}`
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const OPEN_WITHOUT_SESSION = new Map([
  ['/login', 'the page to sign in'],
  ['/api/auth/[...all]', 'Better Auth signs people in here'],
  ['/.well-known/oauth-authorization-server/api/auth', 'outside apps read how to sign in'],
  ['/.well-known/oauth-protected-resource/[[...path]]', 'outside apps read how to sign in'],
  ['/mcp', 'asks for its own token'],
  ['/icon.svg', 'the icon'],
  ['/apple-icon.png', 'the icon'],
])
const NOT_ADDRESSES = new Set(['/_global-error', '/_not-found'])

const { staticRoutes, dynamicRoutes } = BuiltRoutes.parse(
  JSON.parse(await readFile('.next/routes-manifest.json', 'utf8')),
)

const folder = await mkdtemp(join(tmpdir(), 'private-pages-'))
const url = `file:${join(folder, 'sqlite.db')}`
const db = drizzle(url)
await migrate(db, { migrationsFolder: 'drizzle' })
const now = new Date()
await db.insert(user).values({
  id: 'owner',
  name: 'Owner',
  email: 'owner@example.com',
  createdAt: now,
  updatedAt: now,
})

const server = spawn('node_modules/.bin/next', ['start', '--port', String(PORT)], {
  env: { ...process.env, DATABASE_URL: url, BETTER_AUTH_URL: '' },
  stdio: 'ignore',
})

const failures: string[] = []
let tried = 0
try {
  const deadline = Date.now() + 30_000
  while (!(await fetch(`${ORIGIN}/login`).catch(() => undefined))) {
    if (server.exitCode !== null || Date.now() > deadline) throw new Error('The app did not start')
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  for (const { page: route } of [...staticRoutes, ...dynamicRoutes]) {
    if (NOT_ADDRESSES.has(route) || OPEN_WITHOUT_SESSION.has(route)) continue
    const isApi = route.startsWith('/api/')
    const path = route.replaceAll(/\[+(?:\.\.\.)?[^\]]+\]+/g, '1')
    const answered: string[] = []
    for (const method of METHODS) {
      tried++
      const answer = await fetch(ORIGIN + path, { method, redirect: 'manual' })
      const { pathname } = new URL(answer.headers.get('location') ?? '/', ORIGIN)
      const isClosed = isApi
        ? answer.status === 401
        : answer.status === 307 && pathname === '/login'
      if (!isClosed) answered.push(`${method} ${answer.status}`)
    }
    if (answered.length)
      failures.push(`${route} answers a person without a session: ${answered.join(', ')}`)
  }
} finally {
  server.kill()
  await rm(folder, { recursive: true, force: true })
}

if (failures.length) {
  console.error(`Private pages check failed with ${failures.length} violation(s):`)
  for (const failure of failures) console.error(`  - ${failure}`)
  console.error(
    '\nEvery page is private. Close it in proxy.ts, or ask the owner to add it to OPEN_WITHOUT_SESSION.',
  )
  process.exit(1)
}
console.log(`Private pages check passed: ${tried} requests without a session were turned away.`)
