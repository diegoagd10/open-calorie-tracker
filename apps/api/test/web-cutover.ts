import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { migrate } from 'drizzle-orm/libsql/migrator'
import type { AppConfig } from '../src/config/config.js'
import type { Database } from '../src/db/database.js'
import { assertConverted, assertReadyForCutover, CUTOVER_MIGRATION } from '../src/db/web-cutover.js'

const faults = {
  'before-copy': 'UPDATE users',
  'after-copy': 'INSERT INTO ba_account',
  'after-drop': 'ALTER TABLE users',
  'after-marker': 'INSERT INTO oct_cutover',
}

export const rehearseCutover = async (
  db: Database['db'],
  config: AppConfig,
  fault?: keyof typeof faults,
) => {
  if ((await db.all(sql`SELECT name FROM sqlite_schema WHERE name='oct_cutover'`)).length)
    return assertConverted(db)
  await assertReadyForCutover(db, config)
  const dir = await mkdtemp(join(tmpdir(), 'oct-migrate-'))
  try {
    await mkdir(join(dir, 'meta'))
    const entries = [{ idx: 0, tag: 'web', when: CUTOVER_MIGRATION, breakpoints: true }]
    await writeFile(join(dir, 'meta', '_journal.json'), JSON.stringify({ entries }))
    const raw = await readFile(new URL('../drizzle/0011_convert_web.sql', import.meta.url), 'utf8')
    const statements = raw.split('--> statement-breakpoint')
    if (fault) {
      const index = statements.findIndex((statement) => statement.trim().startsWith(faults[fault]))
      if (index === -1) throw new Error('Missing fault injection point')
      statements.splice(index + 1, 0, 'INSERT INTO cutover_check VALUES (0);')
    }
    await writeFile(join(dir, 'web.sql'), statements.join('--> statement-breakpoint'))
    await migrate(db, { migrationsFolder: dir })
    return await assertConverted(db)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
