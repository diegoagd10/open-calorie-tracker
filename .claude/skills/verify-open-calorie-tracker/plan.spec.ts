import assert from 'node:assert/strict'
import { test } from 'node:test'
import { needsDocker } from './plan.ts'

await test('image and dependency changes require all features on Docker', () => {
  const noRead = (): never => assert.fail('unexpected manifest read')
  for (const file of [
    'Dockerfile',
    'docker-compose.verify.yml',
    'docker-compose.yml',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
  ]) {
    assert.ok(needsDocker([file], noRead))
  }
  assert.ok(!needsDocker(['apps/web/src/page.tsx'], noRead))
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
