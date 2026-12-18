import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { test } from 'node:test'
import { instanceAt, newState, writeState } from './model.ts'
import { control } from './recovery.ts'

const root = resolve(import.meta.dirname, '../../..')
const invoke = (url: string, command = 'verify.ts', ...args: string[]) =>
  spawnSync(process.execPath, [join(import.meta.dirname, command), ...args], {
    cwd: root,
    env: { ...process.env, OCT_URL: url },
    encoding: 'utf8',
  })

await test('an interrupted local run names the correct cleanup even from a different port', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'oct-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const previous = process.env['TMPDIR']
  process.env['TMPDIR'] = dir
  t.after(() => {
    if (previous === undefined) delete process.env['TMPDIR']
    else process.env['TMPDIR'] = previous
  })
  const instance = instanceAt(31245)
  mkdirSync(instance.dataDir)
  mkdirSync(instance.evidenceDir)
  const proof = join(instance.evidenceDir, 'keep')
  writeFileSync(proof, 'kept')
  const state = newState(instance, {
    app: 'local',
    repo: root,
    source: { clean: true, commit: 'a'.repeat(40) },
    seedUser: { username: 'sample', password: 'sample' },
    processes: {},
  })
  await writeState(state)
  for (const port of [31245, 31255]) {
    const result = invoke(instanceAt(port).urls.web, 'verify.ts', 'auth')
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes(control + ' down --url ' + instance.urls.web), result.stderr)
  }
  await writeState({ ...state, repo: root + '-other' })
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down').status, 1)
  assert.ok(existsSync(instance.stateFile))
  await writeState(state)
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down', '--dry-run').status, 0)
  assert.ok(existsSync(instance.stateFile))
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down').status, 0)
  assert.ok(!existsSync(instance.dataDir))
  assert.ok(existsSync(proof))
})
