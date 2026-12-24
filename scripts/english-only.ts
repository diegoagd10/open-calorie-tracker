import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import en from 'dictionary-en'
import es from 'dictionary-es'
import { franc } from 'franc-min'
import nspell from 'nspell'
import { GitHubEvent } from './github-event.model.ts'

const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8' })
const dictionary = ({ aff, dic }: typeof en): ReturnType<typeof nspell> =>
  nspell(Buffer.from(aff), Buffer.from(dic))
const english = dictionary(en)
const spanish = dictionary(es)
const projectTerms = ['callee', 'cron', 'diego', 'explorable', 'iterable', 'mise', 'rebase', 'vite']
for (const term of projectTerms) english.add(term)

let failures = 0

function check(source: string, text: string): void {
  for (const [index, line] of text.split('\n').entries()) {
    const words =
      line
        .replace(/https?:\/\/\S+/gu, '')
        .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
        .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
        .toLowerCase()
        .match(/\p{L}+/gu) ?? []
    const unknown = words.filter((word) => !english.correct(word))
    const matches = unknown.filter((word) => word.length >= 4 && spanish.correct(word))
    const prose = line.match(/(?:\p{L}{1,40}[ ,]+){5,}\p{L}+/u)?.[0]
    const language =
      prose && unknown.length > words.length / 2 ? franc(prose, { minLength: 30 }) : 'und'
    if (matches.length || (language !== 'und' && language !== 'eng')) {
      const evidence = matches.length ? [...new Set(matches)].join(', ') : language
      console.error(`${source}:${index + 1}: expected English (${evidence})`)
      failures++
    }
  }
}

function checkFile(file: string): void {
  if (file === 'pnpm-lock.yaml' || file.startsWith('drizzle/')) return
  if (!lstatSync(file, { throwIfNoEntry: false })?.isFile()) return
  check('File name ' + file, file)
  const contents = readFileSync(file, 'utf8')
  if (!contents.includes('\0')) check(file, contents)
}

const files = process.argv.slice(2)
if (files.length) {
  files.forEach(checkFile)
} else {
  git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter(Boolean)
    .forEach(checkFile)

  const event: GitHubEvent = process.env.GITHUB_EVENT_PATH
    ? GitHubEvent.parse(JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')))
    : {}
  if (event.pull_request) {
    check('PR title', event.pull_request.title)
    check('PR description', event.pull_request.body ?? '')
  }

  const previous = event.before && !/^0+$/.test(event.before) ? event.before : 'origin/main'
  const base = event.pull_request?.base?.sha ?? previous
  const head = event.pull_request?.head?.sha ?? 'HEAD'
  for (const sha of git('rev-list', `${base}..${head}`).split('\n').filter(Boolean)) {
    check(`Commit ${sha.slice(0, 7)}`, git('log', '-1', '--format=%B', sha))
  }
}

if (failures) {
  console.error(
    'For a commit message, start again from main on a new branch: git switch -c <new branch> origin/main && git merge --squash <this branch>. Commit the specs first, on their own.',
  )
  process.exit(1)
}
console.log('English check passed.')
