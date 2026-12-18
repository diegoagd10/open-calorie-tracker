import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { api, playwright, screenshot } from './drive.ts'
import { instanceAt, newState, parseEntry, writeState } from './model.ts'
import type { RecordedCommand } from './model.ts'
import { completeRun, publish, record } from './proof.ts'

const repo = resolve(import.meta.dirname, '../../..')

const fixture = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'oct-proof-'))
  const instance = { ...instanceAt(3300), stateFile: join(dir, 'state.json') }
  const state = newState(instance, {
    app: 'local',
    repo,
    source: { clean: true, commit: 'f'.repeat(40) },
    seedUser: { username: 'ana', password: randomUUID() },
    processes: {},
  })
  return { dir, instance, state: { ...state, dataDir: dir, evidenceDir: join(dir, 'proof') } }
}

await test('P1 — success and failure keep routes and status but never record credentials', async (t) => {
  const { dir, state } = await fixture()
  t.after(() => rm(dir, { recursive: true, force: true }))
  const marker = randomUUID()
  const url = state.webUrl + '/login?code=' + marker + '#state=' + marker
  const request = 'POST /v1/token?client_assertion=' + marker
  const commands: RecordedCommand[] = [
    'login',
    'type',
    'snapshot',
    'api',
    'doctor',
    'click',
    'goto',
  ]
  for (const command of commands) {
    const result = {
      ok: true,
      url,
      request,
      status: 200,
      typed: marker,
      aria: [marker],
      checks: [{ name: 'login', ok: true, detail: marker }],
      headers: { 'Set-Cookie': marker, Location: url },
      body: { accessToken: marker, nested: [{ verifier: marker, apiKey: marker }] },
    }
    await record(state, command, ['--password', marker], result)
    const failure = {
      ok: false,
      error: marker,
      next: state.seedUser.password,
      candidates: [marker],
    }
    await record(state, command, ['--password=' + marker], failure)
  }
  const text = await readFile(join(state.evidenceDir, 'transcript.jsonl'), 'utf8')
  assert.equal(text.includes(marker), false)
  assert.equal(text.includes(state.seedUser.password), false)
  const entries = text.trim().split('\n').map(parseEntry)
  assert.deepEqual(
    entries.map((e) => e?.ok),
    commands.flatMap(() => [true, false]),
  )
  assert.match(text, /POST \/v1\/token"/)
  assert.match(text, /"status":200/)
  assert.match(text, /"\/login"/)
})

await test('P2 — only a safe app view can write a screenshot', async (t) => {
  const { dir, instance, state } = await fixture()
  t.after(() => rm(dir, { recursive: true, force: true }))
  const profile = join(dir, 'profile')
  const context = await playwright(repo).chromium.launchPersistentContext(profile, {
    args: ['--remote-debugging-port=0'],
    viewport: null,
  })
  t.after(() => context.close())
  const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
  writeState({ ...state, cdpUrl: 'http://127.0.0.1:' + port })
  const page = context.pages()[0] ?? (await context.newPage())
  const marker = randomUUID()
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<main>Diary</main>' }),
  )
  const capture = (name: string) => screenshot(instance, repo, name, false)
  await page.goto(state.webUrl)
  await page.setContent('<main>Diary</main><section hidden><input type="password"></section>')
  const safe = await capture('diary.png')
  assert.equal(safe.file, 'diary.png')
  assert.match(safe.sha256 ?? '', /^[a-f0-9]{64}$/)
  for (const path of ['/login', '/register', '/connect', '/?code=' + marker, '/#state=' + marker]) {
    await page.goto(state.webUrl + path)
    await assert.rejects(capture('unsafe.png'), /credential/)
  }
  await page.goto(state.webUrl + '/settings')
  for (const attrs of ['type="password"', 'readonly']) {
    await page.setContent('<dialog open><input ' + attrs + ' value="' + marker + '"></dialog>')
    await assert.rejects(capture('unsafe.png'), /credential/)
  }
  assert.deepEqual(await readdir(state.evidenceDir), ['diary.png'])
})

await test('P3 — the API driver removes only the browser cookie encoding', async (t) => {
  const { dir, instance, state } = await fixture()
  t.after(() => rm(dir, { recursive: true, force: true }))
  const profile = join(dir, 'profile')
  const context = await playwright(repo).chromium.launchPersistentContext(profile, {
    args: ['--remote-debugging-port=0'],
    viewport: null,
  })
  t.after(() => context.close())
  const port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]
  let expected = ''
  const server = createServer((request, response) => {
    response.writeHead(request.headers.authorization === 'Bearer ' + expected ? 204 : 401)
    response.end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const address = server.address()
  assert(address && typeof address === 'object')
  writeState({
    ...state,
    cdpUrl: 'http://127.0.0.1:' + port,
    apiUrl: 'http://127.0.0.1:' + address.port,
  })
  const setCookie = (value: string) =>
    context.addCookies([{ name: 'access_token', url: state.webUrl, httpOnly: true, value }])
  const read = () => api(instance, repo, 'GET', '/v1/session', undefined)
  for (const credential of ['old.signed.value', 'oct_web_' + randomUUID() + '.signed%2B%2F%3D']) {
    expected = credential
    await setCookie(encodeURIComponent(credential))
    assert.equal((await read()).status, 204)
  }
  await setCookie('malformed%')
  await assert.rejects(read(), /no session/)
})

await test('offline publication blocks supplemental, interrupted and wrong-mode runs before remote Git', async (t) => {
  const { dir, state } = await fixture()
  t.after(() => rm(dir, { recursive: true, force: true }))
  const env = process.env['PATH']
  t.after(() => {
    process.env['PATH'] = env
    delete process.env['OCT_VERIFY_RUN']
  })
  const head = state.source.commit
  const slug = 'example/oct'
  const stub = (name: string, script: string) =>
    writeFile(join(dir, name), '#!/bin/sh\n' + script, { mode: 0o755 })
  await stub(
    'gh',
    `[ "$1 $2" = "pr view" ] || exit 93
 echo '{"headRefOid":"${head}","body":"","url":"https://github.com/${slug}/pull/1","state":"OPEN"}'`,
  )
  await stub(
    'git',
    `case "$1" in
 rev-parse|merge-base) echo ${head};;
 remote) echo https://github.com/${slug}.git;;
 diff) if [ -f local-only ]; then echo apps/web/src/page.tsx; else echo apps/api/src/seed.ts; fi;;
 ls-remote) echo "remote sentinel" >&2; exit 97;;
 *) exit 94;;
 esac`,
  )
  process.env['PATH'] = dir + ':' + env
  const proof = () => publish(dir, state.evidenceDir, 1)
  const sample = async (app: 'local' | 'docker', commit = head) => {
    const run = randomUUID()
    process.env['OCT_VERIFY_RUN'] = run
    const source = { ...state, app, source: { commit, clean: true } }
    const file = run + '.png'
    const sha256 = createHash('sha256').update(run).digest('hex')
    const capture = { ok: true, file, sha256 }
    const get = { ok: true, status: 200, request: 'GET /v1/session' }
    await record(source, 'api', [], get)
    await record(source, 'screenshot', [], capture)
    await writeFile(join(state.evidenceDir, file), run)
    return run
  }
  const reject = () => assert.rejects(proof, /complete.*Docker/)
  const local = await sample('local')
  await reject()
  await completeRun(state.evidenceDir, local, 'supplemental')
  await reject()
  await completeRun(state.evidenceDir, await sample('local'), 'full')
  await reject()
  await writeFile(join(dir, 'local-only'), '')
  await assert.rejects(proof, /remote sentinel/)
  await rm(join(dir, 'local-only'))
  await completeRun(state.evidenceDir, await sample('docker', 'a'.repeat(40)), 'full')
  await reject()
  const failed = await sample('docker')
  await record({ ...state, app: 'docker' }, 'click', [], { ok: false })
  await rm(join(state.evidenceDir, failed + '.png'))
  const interrupted = await sample('docker')
  await reject()
  await rm(join(state.evidenceDir, interrupted + '.png'))
  const docker = await sample('docker')
  await completeRun(state.evidenceDir, docker, 'full')
  await assert.rejects(proof, /remote sentinel/)
  await writeFile(join(state.evidenceDir, local + '.png'), 'corrupt')
  await assert.rejects(proof, /not the file/)
  await writeFile(join(state.evidenceDir, local + '.png'), local)
  const log = join(state.evidenceDir, 'transcript.jsonl')
  const transcript = await readFile(log, 'utf8')
  await writeFile(log, transcript.trimEnd().split('\n').slice(0, -1).join('\n') + '\n')
  await reject()
})
