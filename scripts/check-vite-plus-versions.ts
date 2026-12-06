#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const REPO = join(import.meta.dirname, '..')
const LOCKED_PACKAGES = ['vitest', '@vitest/coverage-v8'] as const

const unquote = (value: string) => value.trim().replace(/^(['"])(.*)\1$/, '$2')

const readCatalog = (workspaceYaml: string): Map<string, string> => {
  const catalog = new Map<string, string>()
  let inCatalog = false
  for (const raw of workspaceYaml.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '')
    if (/^\s*$/.test(line)) continue
    if (!/^\s/.test(line)) {
      inCatalog = /^catalog:\s*$/.test(line)
      continue
    }
    if (!inCatalog) continue
    const match = /^\s+([^:]+):\s*(.+?)\s*$/.exec(line)
    if (match === null) continue
    const [, key = '', value = ''] = match
    catalog.set(unquote(key), unquote(value))
  }
  return catalog
}

const vitePlusPkg = JSON.parse(
  readFileSync(join(REPO, 'node_modules/vite-plus/package.json'), 'utf8'),
) as { version?: string; dependencies?: Record<string, string> }

const bundledVitest = vitePlusPkg.dependencies?.['vitest']
if (bundledVitest === undefined) {
  console.error('Could not read dependencies.vitest from node_modules/vite-plus/package.json')
  process.exit(1)
}

const catalog = readCatalog(readFileSync(join(REPO, 'pnpm-workspace.yaml'), 'utf8'))
const mismatches = LOCKED_PACKAGES.flatMap((name) => {
  const configured = catalog.get(name)
  return configured === bundledVitest ? [] : [{ name, configured: configured ?? '(missing)' }]
})

if (mismatches.length > 0) {
  const details = mismatches
    .map(({ name, configured }) => `  ${name}: ${configured} (expected ${bundledVitest})`)
    .join('\n')
  console.error(`pnpm-workspace.yaml catalog versions do not match the vitest version bundled by vite-plus (${vitePlusPkg.version ?? 'unknown'}):
${details}

vite-plus refuses to run coverage when @vitest/coverage-v8 or vitest drifts from its bundled vitest.
Set both catalog entries in pnpm-workspace.yaml to ${bundledVitest} and run pnpm install.`)
  process.exit(1)
}
