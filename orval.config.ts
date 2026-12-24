import { defineConfig } from 'orval'
import type { Options } from 'orval'

const generate = (folder: string, tags: string[], schemas?: string[]): Options => ({
  input: { target: 'openapi.yaml', filters: { tags, ...(schemas && { schemas }) } },
  output: {
    target: `${folder}/_lib/api/client.ts`,
    schemas: { path: `${folder}/_lib/api/models`, type: 'zod' },
    namingConvention: 'kebab-case',
    schemaFileExtension: '.model.ts',
    client: 'fetch',
    headers: true,
    clean: true,
    override: {
      fetch: { runtimeValidation: true },
      zod: { strict: { body: true, response: true } },
    },
  },
})

export default defineConfig({
  problems: generate('app/_shared', [], ['Problem']),
  dailyLog: generate('app/(daily-log)', ['Daily log']),
})
