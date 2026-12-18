import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  realpathSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  mkdtempSync,
  existsSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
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

await test('an interrupted local run names the correct cleanup even from a different port', (t) => {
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
  writeState(state)
  for (const port of [31245, 31255]) {
    const result = invoke(instanceAt(port).urls.web, 'verify.ts', '--local', 'auth')
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes(control + ' down --url ' + instance.urls.web), result.stderr)
  }
  writeState({ ...state, repo: root + '-other' })
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down').status, 1)
  assert.ok(existsSync(instance.stateFile))
  writeState(state)
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down', '--dry-run').status, 0)
  assert.ok(existsSync(instance.stateFile))
  assert.equal(invoke(instance.urls.web, 'control-oct.ts', 'down').status, 0)
  assert.ok(!existsSync(instance.dataDir))
  assert.ok(existsSync(proof))
})

for (const phase of ['build', 'servers'])
  await test('SIGINT during ' + phase + ' leaves recoverable sessions', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'oct-signal-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const env = { ...process.env, TMPDIR: dir, OCT_URL: 'http://localhost:31919' }
    const driver = join(import.meta.dirname, 'control-oct.ts')
    const intercept = join(dir, 'interrupt.mjs')
    writeFileSync(
      intercept,
      `
    import cp from 'node:child_process'
    import {syncBuiltinESMExports} from 'node:module'
    const spawn=cp.spawn
    let count=0
    cp.spawn=(cmd,args,options)=>{
      if(!options?.detached) return spawn(cmd,args,options)
      if(cmd==='pnpm'&&args.at(-1)==='build'&&'${phase}'==='servers'||args[0]==='db:seed') return spawn('true',[],options)
      const child=spawn('sleep',['20'],options)
      if(++count===('${phase}'==='servers'?3:1))process.kill(process.pid,'SIGINT')
      return child
    }
    syncBuiltinESMExports()
  `,
    )
    const run = (...args: string[]) =>
      spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8' })
    const interrupted = run('--import', intercept, driver, 'up')
    const dry = run(driver, 'down', '--dry-run')
    const down = run(driver, 'down')
    assert.equal(interrupted.signal, 'SIGINT', interrupted.stdout + interrupted.stderr)
    assert.equal(dry.status, 0, dry.stdout)
    assert.equal(down.status, 0, down.stdout)
    const planned = JSON.parse(dry.stdout) as { wouldStop: { name: string; sid: number }[] }
    assert.deepEqual(
      planned.wouldStop.map((p) => p.name).sort(),
      phase === 'servers' ? ['api', 'browser', 'web'] : ['build'],
    )
    assert.deepEqual((JSON.parse(down.stdout) as { stopped: unknown }).stopped, planned.wouldStop)
    for (const { sid } of planned.wouldStop) assert.ok(!existsSync('/proc/' + sid))
  })

await test('each Codex skill exposes a regular entry file shared with Claude', () => {
  const dir = join(root, '.claude/skills')
  const skills = readdirSync(dir).filter((name) => existsSync(join(dir, name, 'SKILL.md')))
  assert.ok(skills.length >= 5)
  for (const skill of skills) {
    const entry = join(root, '.agents/skills', skill, 'SKILL.md')
    assert.ok(lstatSync(entry).isFile(), entry)
    assert.equal(realpathSync(entry), join(dir, skill, 'SKILL.md'))
  }
})

await test('a supplemental local run cannot override Docker or publish', () => {
  for (const args of [['--docker'], ['--pr', 'invalid']]) {
    const result = invoke(instanceAt(31245).urls.web, 'verify.ts', '--local', ...args)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /--local cannot be combined/)
  }
})
