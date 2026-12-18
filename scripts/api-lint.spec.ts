import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

await test('real lint rejects unvalidated inputs, local catches, new layers and glossary aliases', () => {
  const dir = mkdtempSync('apps/api/src/lint-fixture-')
  try {
    const file = join(dir, 'sample.controller.ts')
    writeFileSync(
      file,
      `
      import { Body, Delete, Query } from '@nestjs/common'
      class FoodRepository {}
      class FoodMapper {}
      class FoodError extends Error {}
      export class Sample {
        @Delete()
        erase(@Body() meal: unknown, @Query() filter: unknown) {
          try { return [meal, filter] } catch { return [] }
        }
      }
    `,
    )
    const { status, stdout, stderr } = spawnSync(
      'pnpm',
      ['exec', 'vp', 'lint', '--format', 'json', file],
      { encoding: 'utf8' },
    )
    assert.equal(status, 1, stderr)
    const report = JSON.parse(stdout) as { diagnostics: { code: string; message: string }[] }
    const errors = report.diagnostics.filter((d) => d.code === 'api(boundary)')
    assert.equal(errors.filter((d) => d.message.includes('ZodValidationPipe')).length, 2, stdout)
    assert.equal(errors.filter((d) => d.message.includes('Drizzle')).length, 3, stdout)
    assert.ok(
      errors.some((d) => d.message.includes('remove')),
      stdout,
    )
    assert.ok(
      errors.some((d) => d.message.includes('exceptions outside')),
      stdout,
    )
    assert.ok(
      report.diagnostics.some(
        (d) => d.code === 'glossary(no-avoided-terms)' && d.message.includes('Food entry'),
      ),
      stdout,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
