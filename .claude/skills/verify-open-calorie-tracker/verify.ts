import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { DEFAULT_URL, parseInstance, readState } from './model.ts'
import { needsDocker } from './plan.ts'
import { features, run } from './features.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { docker: { type: 'boolean' }, pr: { type: 'string' }, help: { type: 'boolean' } },
})
const names = Object.keys(features)
if (values.help) {
  console.log(
    'pnpm verify [--docker] [--pr N] [feature ...]\nDefault: all local features. --docker always runs all. --pr publishes the evidence.\n' +
      names.join(' '),
  )
  process.exit(0)
}
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const base = git('merge-base', 'origin/main', 'HEAD')
const changed = git('diff', '--name-only', '--no-renames', base, 'HEAD').split('\n')
const manifest = (ref: string, path: string) =>
  git('ls-tree', '--name-only', ref, '--', path) ? git('show', ref + ':' + path) : '{}'
const docker =
  values.docker || needsDocker(changed, (path) => [manifest(base, path), manifest('HEAD', path)])
for (const name of positionals)
  if (!names.includes(name)) throw new Error('Unknown feature ' + name)
const instance = parseInstance(process.env['OCT_URL'] ?? DEFAULT_URL)
if (await readState(instance)) throw new Error('Choose an unused OCT_URL for fresh data')
if (values.pr !== undefined) {
  if (!/^[1-9]\d*$/.test(values.pr)) throw new Error('Expected a PR number')
  if (git('status', '--porcelain')) throw new Error('Commit all changes before collecting evidence')
  execFileSync('.claude/formal-verification/check-all.ts', { stdio: 'inherit' })
}
for (const [name, drive] of Object.entries(features)) {
  if (!docker && positionals.length && !positionals.includes(name)) continue
  console.log('Running ' + name)
  if (run('up', ...(docker ? ['--docker'] : [])).status !== 'started')
    throw new Error('Choose an unused OCT_URL for fresh data')
  try {
    run('doctor')
    drive()
    console.log('Passed ' + name)
  } finally {
    run('down')
  }
}
if (values.pr) run('publish', '--pr', values.pr)
