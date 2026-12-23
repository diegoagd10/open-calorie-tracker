import { defineConfig } from 'orval'
import type { Options } from 'orval'

const feature = (tag: string, folder: string): Options => ({
  input: { target: 'openapi.yaml', filters: { tags: [tag] } },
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
  water: feature('Water', 'app/(daily-log)'),
})
