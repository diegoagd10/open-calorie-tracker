import { getAuthTables } from 'better-auth/db'
import { username } from 'better-auth/plugins'
import { getTableColumns } from 'drizzle-orm'
import { type SQLiteTable, getTableConfig } from 'drizzle-orm/sqlite-core'
import { describe, expect, it } from 'vite-plus/test'
import { webSchema } from './schema.js'

describe('Better Auth storage', () => {
  const sdk = getAuthTables({
    advanced: { database: { generateId: 'serial' } },
    plugins: [username()],
  })

  it('maps the username plugin and core fields with serial owner references', () => {
    expect(Object.keys(webSchema).sort()).toEqual(Object.keys(sdk).sort())
    for (const [model, table] of Object.entries<SQLiteTable>(webSchema)) {
      const columns = getTableColumns(table)
      const { indexes } = getTableConfig(table)
      const expected = sdk[model]
      if (!expected) throw new Error(`Unknown model ${model}`)
      expect(Object.keys(columns).sort()).toEqual(['id', ...Object.keys(expected.fields)].sort())
      expect(columns['id']).toMatchObject({ primary: true, dataType: 'number' })
      for (const [key, field] of Object.entries(expected.fields)) {
        const dataType = field.references?.model === 'user' ? 'number' : field.type
        expect(columns[key]?.dataType, `${model}.${key}`).toBe(dataType)
        if (field.unique) expect(columns[key]?.isUnique).toBe(true)
        if (field.index) {
          expect(indexes.some(({ config }) => config.columns[0] === columns[key])).toBe(true)
        }
        if (field.required && model !== 'user') expect(columns[key]?.notNull).toBe(true)
      }
    }
  })
})
