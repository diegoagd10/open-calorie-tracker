import { execFileSync } from 'node:child_process'

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' }).trim()
const isSpec = (file: string): boolean => file.startsWith('e2e/') || file === 'playwright.config.ts'

let base: string
try {
  base = git('merge-base', 'HEAD', 'origin/main')
} catch {
  console.error(
    'e2e guard: origin/main is missing. Fetch it, for example with fetch-depth: 0 in CI.',
  )
  process.exit(1)
}

const commits = git('rev-list', '--reverse', '--no-merges', `${base}..HEAD`)
  .split('\n')
  .filter(Boolean)
  .map((sha) => {
    const files = git('diff-tree', '-z', '--no-commit-id', '--name-only', '-r', sha)
      .split('\0')
      .filter(Boolean)
    return {
      name: `${sha.slice(0, 7)} ${git('log', '-1', '--format=%s', sha)}`,
      specs: files.filter(isSpec),
      others: files.filter((file) => !isSpec(file)),
    }
  })

const first = commits.at(0)
const problems = [
  ...commits
    .filter((commit) => commit.specs.length > 0 && commit.others.length > 0)
    .map((commit) => `${commit.name}: changes specs and other files in the same commit`),
  ...(first && commits.some((commit) => commit.specs.length > 0) && first.specs.length === 0
    ? [`${first.name}: the first commit of a branch that changes specs must be a spec commit`]
    : []),
]

if (problems.length > 0) {
  console.error('e2e guard failed:')
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error(
    'Commit specs first, on their own. When a spec is wrong, fix it in its own commit that explains why.\n' +
      'A commit that is already made cannot be repaired. Start again from main on a new branch:\n' +
      '  git switch -c <new branch> origin/main && git merge --squash <this branch>\n' +
      '  git commit -m "<specs>" -- e2e && git commit -m "<everything else>"\n' +
      'Then open a pull request from the new branch and close the old one.',
  )
  process.exit(1)
}

console.log('e2e guard passed: specs come first, and every spec change is in its own commit.')
