import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { DEFAULT_URL, parseInstance, readState } from './model.ts'
import { needsDocker } from './plan.ts'
import { alternative, cleanup, control } from './recovery.ts'
import { features, run } from './features.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    local: { type: 'boolean' },
    docker: { type: 'boolean' },
    pr: { type: 'string' },
    help: { type: 'boolean' },
  },
})
const names = [...Object.keys(features), 'connections']
if (values.help) {
  console.log(
    'pnpm verify [--docker | --local] [--pr N] [feature ...]\nImage changes or --docker run all features on Docker. --local is for supplemental checks only. --pr verifies and publishes.\n' +
      names.join(' ') +
      '\nSettings includes connections. Populated grants use separate local web and API tests, never hosted clients.' +
      '\nFormal only: .claude/formal-verification/check-all.ts (also run by --pr)' +
      '\nCustom actions and evidence: ' +
      control +
      ' --help' +
      '\nInterrupted? ' +
      cleanup('http://localhost:<port>') +
      '\nSee .claude/skills/verify-open-calorie-tracker/SKILL.md',
  )
  process.exit(0)
}
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const base = git('merge-base', 'origin/main', 'HEAD')
const changed = git('diff', '--name-only', '--no-renames', base, 'HEAD').split('\n')
const manifest = (ref: string, path: string) =>
  git('ls-tree', '--name-only', ref, '--', path) ? git('show', ref + ':' + path) : '{}'
if (values.local && (values.docker || values.pr !== undefined))
  throw new Error('--local cannot be combined with --docker or --pr')
const required = needsDocker(changed, (path) => [manifest(base, path), manifest('HEAD', path)])
if (values.local && required)
  console.log('Supplemental local run. Docker verification is still required.')
const docker = values.docker || (required && !values.local)
for (const name of positionals)
  if (!names.includes(name)) throw new Error('Unknown feature ' + name)
const instance = parseInstance(process.env['OCT_URL'] ?? DEFAULT_URL)
const previous = await readState(instance)
if (previous)
  throw new Error(
    instance.urls.web +
      ' in use by ' +
      previous.repo +
      '\n' +
      (previous.repo === git('rev-parse', '--show-toplevel')
        ? cleanup(instance.urls.web)
        : alternative(instance.webPort)),
  )
console.log('Evidence directory ' + instance.evidenceDir)
if (values.pr !== undefined) {
  if (!/^[1-9]\d*$/.test(values.pr)) throw new Error('Expected a PR number')
  if (git('status', '--porcelain')) throw new Error('Commit all changes before collecting evidence')
  execFileSync('.claude/formal-verification/check-all.ts', { stdio: 'inherit' })
}
if (positionals.includes('connections') && !positionals.includes('settings'))
  positionals.push('oauth')
const scenarios = Object.entries(features)
if (docker && positionals.length)
  scenarios.sort(([a], [b]) => Number(positionals.includes(b)) - Number(positionals.includes(a)))
for (const [name, drive] of scenarios) {
  if (!docker && positionals.length && !positionals.includes(name)) continue
  console.log('Running ' + name)
  if (run('up', ...(docker ? ['--docker'] : [])).status !== 'started')
    throw new Error(cleanup(instance.urls.web))
  try {
    run('doctor')
    drive()
    console.log('Passed ' + name)
  } finally {
    run('down')
  }
}
if (
  docker ||
  !positionals.length ||
  positionals.includes('settings') ||
  positionals.includes('connections')
) {
  console.log('Running connections with local synthetic approvals')
  const test = (name: string, ...specs: string[]) =>
    execFileSync(
      'pnpm',
      ['--filter', name, 'exec', 'vp', 'test', 'run', '--passWithNoTests=false', ...specs],
      { stdio: 'inherit' },
    )
  test(
    'api',
    'test/connection-tools.e2e-spec.ts',
    'test/connections.e2e-spec.ts',
    'test/connection-regressions.e2e-spec.ts',
  )
  test('web', 'test/connections.e2e-spec.ts')
  console.log('Passed connections')
}
if (values.pr) run('publish', '--pr', values.pr)
