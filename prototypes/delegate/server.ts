import { createHmac } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { createIssuer, callback, issuer, resource } from './issuer.ts'
import { openTracker } from './resource.ts'

const link = z.object({
  subject: z.string().min(1),
  clientId: z.string().min(1),
  userId: z.number().int().positive(),
  username: z.string(),
})
type Link = z.infer<typeof link>

const bootstrap = process.argv[2] === 'init'
const credentials = bootstrap
  ? z
      .object({
        OCT_USERNAME: z.string().regex(/^[A-Za-z0-9]{1,32}$/),
        OCT_PASSWORD: z.string().min(8).max(128),
        DELEGATE_EMAIL: z.email(),
        DELEGATE_PASSWORD: z.string().min(8).max(128),
      })
      .parse(process.env)
  : undefined
const dir = process.env['OCT_DATA_DIR']
const master = process.env['OCT_MASTER_SECRET']
if (!dir || !isAbsolute(dir) || !master || master.length < 32)
  throw new Error(
    'Set an absolute OCT_DATA_DIR and a random OCT_MASTER_SECRET of at least 32 characters',
  )

process.umask(0o077)
if (bootstrap && !existsSync(dir)) mkdirSync(dir, { mode: 0o700 })
const stat = lstatSync(dir)
if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o777) !== 0o700)
  throw new Error('Use a private directory owned by this user with mode 0700')
const path = join(dir, 'oct.db')
const authPath = join(dir, 'issuer.db')
if (bootstrap === existsSync(authPath) || (!bootstrap && !existsSync(path)))
  throw new Error('Use init exactly once. Keep both database files together.')
for (const file of [authPath, path]) {
  const entry = lstatSync(file, { throwIfNoEntry: false })
  if (
    entry &&
    (!entry.isFile() ||
      entry.uid !== stat.uid ||
      entry.nlink !== 1 ||
      (entry.mode & 0o777) !== 0o600)
  )
    throw new Error('Use private SQLite files owned by this user with mode 0600')
}

const derive = (label: string) => createHmac('sha256', master).update(label).digest('hex')
const seal = ({ subject, clientId, userId, username }: Link) =>
  derive(JSON.stringify([issuer, subject, clientId, callback, resource, userId, username]))
const tracker = await openTracker(path, derive('tracker'), derive('api-keys'))
const db = new DatabaseSync(path)
if (bootstrap && db.prepare('SELECT 1 FROM api_keys LIMIT 1').get())
  throw new Error('Use a tracker without imported encrypted API keys')
const owner = credentials
  ? await tracker.identify(credentials.OCT_USERNAME, credentials.OCT_PASSWORD)
  : undefined
const authDB = new DatabaseSync(authPath)
const provider = await createIssuer(authDB, derive('issuer'))
if (credentials && owner) {
  const client = await provider.register(credentials.DELEGATE_EMAIL, credentials.DELEGATE_PASSWORD)
  db.exec(`CREATE TABLE delegate_link (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    subject TEXT NOT NULL,
    clientId TEXT NOT NULL,
    userId INTEGER NOT NULL REFERENCES users(id),
    username TEXT NOT NULL,
    seal TEXT NOT NULL
  ) STRICT`)
  db.prepare('INSERT INTO delegate_link VALUES (1, ?, ?, ?, ?, ?)').run(
    client.subject,
    client.clientId,
    owner.userId,
    owner.username,
    seal({ ...client, ...owner }),
  )
}
const binding = link
  .extend({ seal: z.string() })
  .parse(
    db
      .prepare(
        'SELECT d.* FROM delegate_link d JOIN users u ON u.id=d.userId AND u.username=d.username',
      )
      .get(),
  )
db.close()
const registered = authDB.prepare(`SELECT 1 FROM oauthClient c JOIN user u ON u.id=c.userId
  WHERE u.id=? AND c.clientId=? AND c.redirectUris=? AND NOT c.disabled`)
if (
  binding.seal !== seal(binding) ||
  !registered.get(binding.subject, binding.clientId, JSON.stringify([callback]))
)
  throw new Error('Delegate owner, client, callback, or master secret mismatch')

await provider.listen()
await tracker.listen(binding)
if (process.send) process.send({ clientId: binding.clientId })
else console.log(JSON.stringify({ clientId: binding.clientId, resource }))
