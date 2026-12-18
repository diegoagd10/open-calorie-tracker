#!/usr/bin/env -S node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON
import { spawnSync } from 'node:child_process'
import { existsSync, globSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, relative } from 'node:path'
import type * as Playwright from 'playwright'

const repo = join(import.meta.dirname, '../..')

const missingTool = () => {
  if (spawnSync('pnpm', ['--version']).error !== undefined) {
    return 'pnpm is not on PATH. Run mise install, or npm install -g corepack@0.36.0 && corepack enable (see README.md)'
  }
  if (!existsSync(join(repo, 'apps/web/node_modules/playwright')))
    return 'Playwright is missing. Run pnpm install --frozen-lockfile at the repository root.'
  const requireFromWeb: (id: 'playwright') => typeof Playwright = createRequire(
    join(repo, 'apps/web/package.json'),
  )
  const { chromium } = requireFromWeb('playwright')
  if (!existsSync(chromium.executablePath())) {
    return `Chromium is missing at ${chromium.executablePath()}. Run pnpm --filter web exec playwright install chromium`
  }
  return undefined
}

const missing = missingTool()
if (missing !== undefined) {
  console.error(missing)
  process.exit(1)
}

const minutes = (milliseconds: number) => `${(milliseconds / 60_000).toFixed(1)} min`

const started = Date.now()
const checks = globSync(join(import.meta.dirname, '../skills/formal-verify-*/check.ts')).sort()
for (const model of ['day-boundaries', 'log-once', 'login-lock', 'oauth']) {
  if (!checks.some((check) => basename(dirname(check)) === 'formal-verify-' + model))
    throw new Error('Missing formal verification for ' + model)
}
const results = checks.map((check) => {
  const name = basename(dirname(check))
  console.log(`\n=== ${name}`)
  const start = Date.now()
  const passed = spawnSync(check, { stdio: 'inherit' }).status === 0
  console.log(`=== ${name} ${passed ? 'passed' : 'failed'} in ${minutes(Date.now() - start)}`)
  return { check, name, passed }
})
const failed = results.filter(({ passed }) => !passed)

for (const { check, name } of failed) {
  console.log(
    `\n${name}: if only covered code changed, review the diff against the model and replay before running ${relative(process.cwd(), check)} --confirm`,
  )
}
console.log(`\nAll checks took ${minutes(Date.now() - started)}.`)
console.log(
  failed.length === 0 && checks.length > 0
    ? `\nAll ${checks.length} formal verifications pass.`
    : `\nFailed: ${failed.map(({ name }) => name).join(', ') || 'no formal verification found'}`,
)
process.exitCode = failed.length === 0 && checks.length > 0 ? 0 : 1
