import assert from 'node:assert/strict'
import { test } from 'node:test'
import { needsDocker } from './plan.ts'

await test('image and dependency changes require all features on Docker', () => {
  const noRead = (): never => assert.fail('unexpected manifest read')
  for (const file of [
    'Dockerfile',
    '.dockerignore',
    'scripts/temps-start.ts',
    'mise.toml',
    'docker-compose.verify.yml',
    'docker-compose.yml',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
  ]) {
    assert.ok(needsDocker([file], noRead))
  }
  assert.ok(!needsDocker(['apps/web/src/page.tsx'], noRead))
  assert.ok(
    needsDocker(['apps/api/package.json'], () => [
      '{"scripts":{"build":"nest build"}}',
      '{"scripts":{"build":"true"}}',
    ]),
  )
  const before = '{"dependencies":{"zod":"1"}}'
  assert.ok(needsDocker(['apps/api/package.json'], () => [before, '{"dependencies":{"zod":"2"}}']))
  assert.ok(needsDocker(['package.json'], () => [before, '{}']))
  assert.ok(
    !needsDocker(['package.json'], () => [
      before,
      '{"scripts":{"test":"vp test"},"dependencies":{"zod":"1"}}',
    ]),
  )
})

await test('image builds track framework outputs, deploy metadata, startup and migrations', () => {
  const noRead = (): never => assert.fail('unexpected manifest read')
  for (const file of [
    'apps/web/next.config.ts',
    'apps/api/nest-cli.json',
    'apps/api/tsconfig.build.json',
    'apps/api/tsconfig.json',
    'apps/web/tsconfig.json',
    'tsconfig.base.json',
    'packages/shared/tsconfig.json',
    'packages/shared/vite.config.ts',
    'apps/api/drizzle/0009_new.sql',
    'apps/api/drizzle/meta/_journal.json',
    'apps/api/src/db/web-cutover.ts',
    'apps/api/src/db/database.ts',
    'apps/api/src/db/schema.ts',
    'apps/api/src/main.ts',
    'apps/api/src/seed.ts',
    'apps/api/src/db/seed.ts',
    'apps/api/src/config/config.ts',
    'apps/api/src/config/new-env.ts',
    'apps/api/src/auth/web/better-auth/maintenance.ts',
    'apps/web/src/clients/http.ts',
    'apps/api/src/app.module.ts',
    'apps/api/src/health/health.controller.ts',
    'apps/api/.npmignore',
    '.npmrc',
  ]) {
    assert.ok(needsDocker([file], noRead), file)
  }
  for (const file of [
    'apps/api/src/food-entries/food-entries.service.ts',
    'apps/web/src/components/food-log/entry-list.tsx',
    'apps/api/test/migrations.e2e-spec.ts',
    'docs/decisions.md',
  ])
    assert.ok(!needsDocker([file], noRead), file)
  for (const field of ['files', 'exports', 'main', 'type', 'engines', 'bin'])
    assert.ok(
      needsDocker(['packages/shared/package.json'], () => [
        '{}',
        JSON.stringify({ [field]: 'changed' }),
      ]),
      field,
    )
})
