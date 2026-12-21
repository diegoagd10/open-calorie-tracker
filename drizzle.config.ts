import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './app/_shared/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL || 'file:data/sqlite.db' },
})
