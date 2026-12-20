import { execFileSync } from 'node:child_process'

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const lines = (text: string) => text.split('\n').filter(Boolean)
const paths = (command: string, ...args: string[]) =>
  git(command, '-z', ...args)
    .split('\0')
    .filter(Boolean)
const isSpec = (file: string) => file.startsWith('e2e/') || file === 'playwright.config.ts'
const isImplementation = (file: string) => !isSpec(file)

let base: string
try {
  base = git('merge-base', 'HEAD', 'origin/main')
} catch {
  console.error(
    'e2e guard: origin/main is missing. Fetch it, for example with fetch-depth: 0 in CI.',
  )
  process.exit(1)
}

const existsOnMain = (file: string) => {
  try {
    execFileSync('git', ['cat-file', '-e', `${base}:${file}`], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const committed = lines(git('rev-list', '--reverse', '--no-merges', `${base}..HEAD`)).map(
  (sha) => ({
    sha: sha.slice(0, 7),
    files: paths('diff-tree', '--no-commit-id', '--name-only', '-r', sha),
  }),
)
const uncommitted = [
  ...paths('diff', '--name-only', 'HEAD'),
  ...paths('ls-files', '--others', '--exclude-standard'),
]
const steps = [...committed, { sha: 'uncommitted', files: uncommitted }]
const changed = new Set(steps.flatMap((step) => step.files))

const problems: string[] = []

if ([...changed].some(isImplementation)) {
  for (const file of [...changed].filter((f) => isSpec(f) && existsOnMain(f))) {
    problems.push(`${file} is already on main, and this branch also changes the implementation.`)
  }
}

const firstImplementation = steps.find((step) => step.files.some(isImplementation))
if (firstImplementation) {
  for (const step of steps.slice(steps.indexOf(firstImplementation))) {
    for (const file of step.files.filter((f) => isSpec(f) && !existsOnMain(f))) {
      problems.push(
        `${file} changes in ${step.sha}, after the implementation started in ${firstImplementation.sha}.`,
      )
    }
  }
}

const isRoute = (file: string) => /^app\/.*\/(page|route)\.[jt]sx?$/.test(file)
const addedRoutes = [
  ...paths('diff', '--find-renames', '--name-only', '--diff-filter=A', base),
  ...paths('ls-files', '--others', '--exclude-standard'),
].filter(isRoute)
const newSpecs = [...changed].filter((f) => f.startsWith('e2e/') && !existsOnMain(f))
if (addedRoutes.length > 0 && newSpecs.length === 0) {
  problems.push(`${addedRoutes.join(', ')} is new, but this branch adds no new spec in e2e/.`)
}

if (problems.length > 0) {
  console.error('e2e guard failed: specs are locked once a branch changes anything outside e2e/.')
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error(
    'Write every spec in its own commits before any other change. To fix a spec that is already on main, change it in a PR that changes nothing else.',
  )
  process.exit(1)
}

console.log(
  firstImplementation
    ? 'e2e guard passed: specs were written before the implementation and none on main were touched.'
    : 'e2e guard passed: this branch only changes specs.',
)
