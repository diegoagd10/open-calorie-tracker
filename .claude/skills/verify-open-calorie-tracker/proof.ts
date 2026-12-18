import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { requiresDocker } from './plan.ts'
import { Failure, METHODS, field, parseEntry } from './model.ts'
import type { Entry, RecordedCommand, Source, State } from './model.ts'

const TRANSCRIPT = 'transcript.jsonl'
const COMPLETIONS = 'completed.txt'
const BLOCK_START = '<!-- oct-verify:start -->'
const BLOCK_END = '<!-- oct-verify:end -->'
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024

type Capture = { file: string; sha256: string }
type PullRequest = { commit: string; body: string; url: string; slug: string; state: string }
type Evidence = {
  slug: string
  commit: string
  evidenceCommit: string
  entries: Entry[]
  files: string[]
}

const directoryOf = (commit: string): string => commit.slice(0, 12)

const routes = new Set([
  '/',
  '/login',
  '/register',
  '/settings',
  '/weight',
  '/connect',
  '/mcp',
  '/v1/setup',
  '/v1/health',
  '/v1/login',
  '/v1/register',
  '/v1/token',
  '/v1/session',
  '/v1/logout',
  '/v1/mcp',
  '/v1/daily-log',
  '/v1/daily-summaries',
  '/v1/food-entries',
  '/v1/water-entries',
  '/v1/weight-entries',
  '/v1/weight-history',
  '/v1/serving-sizes',
  '/v1/products',
  '/v1/settings/profile',
  '/v1/settings/password',
  '/v1/settings/api-keys',
  '/v1/settings/daily-goals',
  '/v1/settings/weight-goal',
  '/v1/settings/connections',
  '/api/auth/oauth2/authorize',
  '/api/auth/oauth2/token',
  '/api/auth/oauth2/revoke',
  '/.well-known/oauth-protected-resource',
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server/api/auth',
])

const routeOf = (value: unknown) => {
  if (typeof value !== 'string') return undefined
  const path = URL.parse(value, 'http://localhost')?.pathname
  if (path === undefined) return undefined
  if (routes.has(path)) return path
  const base = path.replace(/\/(?:\d+|:id)$/, '')
  return routes.has(base) ? base + '/:id' : undefined
}

const captureOf = ({ command, result }: Entry): Capture | undefined => {
  const file = field(result, 'file')
  const sha256 = field(result, 'sha256')
  return command === 'screenshot' &&
    typeof file === 'string' &&
    /^(?:[\w-]+\/)*[\w-]+(?:\.\d{3}Z(?:-mobile)?)?\.png$/.test(file) &&
    !file.includes('oct_live_') &&
    typeof sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(sha256)
    ? { file, sha256 }
    : undefined
}

const publicResult = (entry: Entry) => {
  const { command, result, argv } = entry
  if (command === 'screenshot') return captureOf(entry) ?? {}
  if (command === 'api') {
    const request = field(result, 'request')
    const [method, path] = typeof request === 'string' ? request.split(' ') : argv
    const route = routeOf(path)
    const status = field(result, 'status')
    return {
      request: METHODS.some((m) => m === method) && route ? `${method} ${route}` : undefined,
      status: typeof status === 'number' ? status : undefined,
    }
  }
  if (command === 'doctor') {
    const checks = field(result, 'checks')
    const passed = field(result, 'passed')
    if (typeof checks === 'number' && typeof passed === 'number') return { checks, passed }
    if (Array.isArray(checks)) {
      return {
        checks: checks.length,
        passed: checks.filter((check: unknown) => field(check, 'ok') === true).length,
      }
    }
  }
  return { url: routeOf(field(result, 'url')) }
}

const toLine = (entry: Entry): string =>
  `${JSON.stringify({ ...entry, argv: [], result: publicResult(entry) })}\n`

const isApiRead = ({ command, result }: Entry): boolean => {
  const request = field(result, 'request')
  const status = field(result, 'status')
  return (
    command === 'api' &&
    typeof request === 'string' &&
    request.startsWith('GET ') &&
    typeof status === 'number' &&
    status >= 200 &&
    status < 300
  )
}

const latestCaptures = (entries: Entry[]): Capture[] => [
  ...new Map(
    entries.flatMap((entry) => captureOf(entry) ?? []).map((capture) => [capture.file, capture]),
  ).values(),
]

const batch = (entry: Entry) => entry.run ?? entry.startedAt
const digest = (entries: Entry[]) =>
  createHash('sha256').update(entries.map(toLine).join('')).digest('hex')
type Scope = 'full' | 'supplemental' | 'custom'
export async function completeRun(dir: string, run: string, scope: Scope) {
  const commands = (await readEntries(dir)).commands.filter((entry) => batch(entry) === run)
  if (!commands.length || commands.some((entry) => !entry.source.clean)) return
  if (
    scope === 'custom' &&
    (commands.some((entry) => !entry.ok) || !commands.some(isApiRead) || !commands.some(captureOf))
  )
    return
  await appendFile(join(dir, COMPLETIONS), scope + ' ' + digest(commands) + '\n')
}

const provingEntries = (
  { commands, completed }: Awaited<ReturnType<typeof readEntries>>,
  commit: string,
  repo = process.cwd(),
): Entry[] => {
  const kept: Entry[] = []
  const full = new Set<string>()
  for (const group of Map.groupBy(commands, batch).values()) {
    const app = group[0]?.app
    if (!app || !group.every((e) => e.app === app && e.source.commit === commit && e.source.clean))
      continue
    const hash = digest(group)
    if (completed.has('full ' + hash)) {
      if (!group.some(isApiRead) || !group.some((e) => captureOf(e))) continue
      full.add(app)
    } else if (!completed.has('supplemental ' + hash) && !completed.has('custom ' + hash)) continue
    kept.push(...group)
  }
  if (!full.has('docker') && (!full.has('local') || requiresDocker(repo))) {
    throw new Failure(
      'No complete verification for ' +
        commit +
        ' in the required mode. Supplemental runs cannot replace Docker proof.',
      'From a clean checkout of the PR head run pnpm verify with this OCT_URL, then retry publish. Use --docker to force Docker.',
    )
  }
  return kept
}

const slugOfRemote = (url: string): string | undefined =>
  /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@(?:ssh\.)?github\.com(?::\d+)?\/)([^/]+\/[^/]+?)(?:\.git)?\/?$/i.exec(
    url,
  )?.[1]

const parsePullRequest = (text: string): PullRequest => {
  const value: unknown = JSON.parse(text)
  const commit = field(value, 'headRefOid')
  const body = field(value, 'body')
  const url = field(value, 'url')
  const state = field(value, 'state')
  const slug =
    typeof url === 'string' ? /^https:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\//.exec(url)?.[1] : undefined
  if (
    typeof commit !== 'string' ||
    typeof body !== 'string' ||
    typeof url !== 'string' ||
    typeof state !== 'string' ||
    slug === undefined
  ) {
    throw new Failure('gh pr view printed an unknown shape', 'Update gh, then rerun publish')
  }
  return { commit, body, url, slug, state }
}

const count = (total: number, noun: string): string => `${total} ${noun}${total === 1 ? '' : 's'}`

const blobUrl = ({ slug, commit, evidenceCommit }: Evidence, file: string): string => {
  const path = [directoryOf(commit), ...file.split('/')].map((part) =>
    encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29'),
  )
  return `https://github.com/${slug}/blob/${evidenceCommit}/${path.join('/')}`
}

const runRows = (entries: Entry[]): string[] =>
  [...Map.groupBy(entries, (entry) => `${entry.startedAt} | ${entry.app}`)].map(
    ([run, commands]) =>
      `| ${run} | ${commands.length} | ${commands.filter((entry) => !entry.ok).length} |`,
  )

const proofBlock = (evidence: Evidence): string[] => [
  BLOCK_START,
  '',
  `Verified commit: ${evidence.commit}`,
  '',
  `Apps: ${[...new Set(evidence.entries.map((entry) => entry.app))].sort().join(', ')}. [Transcript](${blobUrl(evidence, TRANSCRIPT)}) of ${count(evidence.entries.length, 'command')}. A failed command can be an expected check.`,
  '',
  '| Run started | App | Commands | Failed commands |',
  '| --- | --- | --- | --- |',
  ...runRows(evidence.entries),
  '',
  '<details>',
  `<summary>${count(evidence.files.length, 'screenshot')}</summary>`,
  '',
  ...evidence.files.flatMap((file) => {
    const alt = file.replace(/[[\]\\]/g, String.raw`\$&`)
    return [`![${alt}](${blobUrl(evidence, file)}?raw=true)`, '']
  }),
  '</details>',
  '',
  BLOCK_END,
]

const openLines = (lines: string[]): { text: string; index: number }[] => {
  let fence: string | undefined
  return lines.flatMap((raw, index) => {
    const text = raw.replace(/\r?\n$/, '')
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(text)
    const [, run = '', info = ''] = marker ?? []
    if (fence !== undefined) {
      if (run.startsWith(fence) && info.trim() === '') fence = undefined
      return []
    }
    if (run !== '' && !(run.startsWith('`') && info.includes('`'))) {
      fence = run
      return []
    }
    return [{ text, index }]
  })
}

const withBlock = (body: string, block: string[]): string => {
  const eol = body.includes('\r\n') ? '\r\n' : '\n'
  const text = block.join(eol)
  const lines = body.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const open = openLines(lines)
  const indexOf = (marker: string, from = 0) =>
    open.find((line) => line.index >= from && line.text.trim() === marker)?.index
  const firstStart = indexOf(BLOCK_START)
  const end = firstStart === undefined ? undefined : indexOf(BLOCK_END, firstStart)
  const start = open.findLast(
    (line) => end !== undefined && line.index < end && line.text.trim() === BLOCK_START,
  )?.index
  if (start !== undefined && end !== undefined) {
    const ending = /\r?\n$/.exec(lines[end] ?? '')?.[0] ?? ''
    return [...lines.slice(0, start), text, ending, ...lines.slice(end + 1)].join('')
  }
  const heading = open.find((line) => /^ {0,3}## +Verification *#* *$/i.test(line.text))?.index
  const before = heading === undefined ? body : lines.slice(0, heading + 1).join('')
  const after = heading === undefined ? '' : lines.slice(heading + 1).join('')
  const gap = (part: string) => (part === '' || part.endsWith('\n') ? '' : eol)
  if (heading === undefined) {
    const separator = body === '' ? '' : `${gap(body)}${eol}`
    return `${before}${separator}## Verification${eol}${eol}${text}${eol}`
  }
  const blank = after === '' || /^\r?\n/.test(after) ? '' : eol
  return `${before}${gap(before)}${eol}${text}${eol}${blank}${after}`
}

type ExecOptions = { input?: string | Buffer; env?: Record<string, string> }

type Exec = (command: [string, ...string[]], next: string, options?: ExecOptions) => Promise<string>

const execIn =
  (repo: string): Exec =>
  async ([bin, ...args], next, { input, env }: ExecOptions = {}) => {
    const pending = promisify(execFile)(bin, args, {
      cwd: repo,
      env: { ...process.env, ...env },
      maxBuffer: MAX_OUTPUT_BYTES,
    })
    if (input !== undefined) pending.child.stdin?.end(input)
    try {
      return (await pending).stdout
    } catch (error) {
      const stderr = field(error, 'stderr')
      const reason = typeof stderr === 'string' && stderr.trim() !== '' ? stderr : String(error)
      throw new Failure(`${bin} ${args.slice(0, 2).join(' ')} failed: ${reason.trim()}`, next)
    }
  }

const GIT_NEXT = 'Check that this checkout is a git repository, then rerun'
const GH_NEXT = 'Check `gh auth status` and the PR number, then rerun publish'
const ORIGIN_NEXT = 'Check that you can push to origin, then rerun publish. It is safe to rerun'

const headOf = async (exec: Exec): Promise<string> =>
  (await exec(['git', 'rev-parse', 'HEAD'], GIT_NEXT)).trim()

export const readSource = async (repo: string): Promise<Source> => {
  const exec = execIn(repo)
  const status = await exec(['git', 'status', '--porcelain', '--untracked-files=normal'], GIT_NEXT)
  return { commit: await headOf(exec), clean: status === '' }
}

export const record = async (
  state: State,
  command: RecordedCommand,
  argv: string[],
  result: { ok: boolean },
): Promise<void> => {
  const { source, app, startedAt, evidenceDir } = state
  const at = new Date().toISOString()
  const run = process.env['OCT_VERIFY_RUN']?.match(/^[0-9a-f-]{36}$/)?.[0]
  const entry: Entry = {
    at,
    ...(run ? { run } : {}),
    source,
    app,
    startedAt,
    command,
    argv,
    ok: result.ok,
    result,
  }
  await mkdir(evidenceDir, { recursive: true })
  await appendFile(join(evidenceDir, TRANSCRIPT), toLine(entry))
}

const readPullRequest = async (exec: Exec, pr: number, head: string): Promise<PullRequest> => {
  const pullRequest = parsePullRequest(
    await exec(['gh', 'pr', 'view', String(pr), '--json', 'headRefOid,body,url,state'], GH_NEXT),
  )
  const { commit, slug, state, url } = pullRequest
  if (state !== 'OPEN') {
    throw new Failure(`${url} is ${state}, not OPEN`, 'Pass the number of an open PR')
  }
  const origin = (await exec(['git', 'remote', 'get-url', '--push', 'origin'], GIT_NEXT)).trim()
  if (slugOfRemote(origin)?.toLowerCase() !== slug.toLowerCase()) {
    throw new Failure(
      `origin does not push to ${slug}, the repository of ${url}`,
      `Point origin at https://github.com/${slug}, or run publish from a checkout of it`,
    )
  }
  if (commit !== head) {
    throw new Failure(
      `the head of ${url} is ${commit}, but HEAD here is ${head}`,
      'Push HEAD to the PR branch, or check out the head of the PR and verify that commit',
    )
  }
  return pullRequest
}

const readEntries = async (evidenceDir: string) => {
  const text = await readFile(join(evidenceDir, TRANSCRIPT), 'utf8').catch(() => '')
  const commands = text.split('\n').flatMap((line) => {
    const entry = parseEntry(line)
    return entry && toLine(entry).trim() === line ? [entry] : []
  })
  const receipts = await readFile(join(evidenceDir, COMPLETIONS), 'utf8').catch(() => '')
  return { commands, completed: new Set(receipts.split('\n')) }
}

const readCapture = async (evidenceDir: string, { file, sha256 }: Capture): Promise<Buffer> => {
  const path = join(evidenceDir, file)
  const png = await readFile(path).catch(() => undefined)
  if (png === undefined || createHash('sha256').update(png).digest('hex') !== sha256) {
    throw new Failure(
      `${path} is ${png === undefined ? 'missing' : 'not the file the screenshot command wrote'}`,
      `Take it again on this commit: screenshot ${file}`,
    )
  }
  return png
}

const evidenceTree = async (exec: Exec, files: Map<string, string | Buffer>): Promise<string> => {
  const scratch = await mkdtemp(join(tmpdir(), 'oct-verify-index-'))
  try {
    const env = { GIT_INDEX_FILE: join(scratch, 'index') }
    const rows: string[] = []
    for (const [file, input] of files) {
      const blob = await exec(['git', 'hash-object', '-w', '--stdin'], GIT_NEXT, { input })
      rows.push(`100644 ${blob.trim()}\t${file}\0`)
    }
    const input = rows.join('')
    await exec(['git', 'update-index', '-z', '--index-info'], GIT_NEXT, { input, env })
    return (await exec(['git', 'write-tree'], GIT_NEXT, { env })).trim()
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

const pushEvidence = async (
  exec: Exec,
  branch: string,
  commit: string,
  files: Map<string, string | Buffer>,
): Promise<string> => {
  const ref = `refs/heads/${branch}`
  const listed = await exec(['git', 'ls-remote', 'origin', ref], ORIGIN_NEXT)
  const tip = listed.split('\t')[0]?.trim() ?? ''
  let kept: string[] = []
  if (tip !== '') {
    await exec(
      ['git', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', ref],
      ORIGIN_NEXT,
    )
    const directory = directoryOf(commit)
    kept = (await exec(['git', 'ls-tree', '-z', tip], GIT_NEXT))
      .split('\0')
      .filter((row) => row !== '' && row.split('\t')[1] !== directory)
  }
  const subtree = `040000 tree ${await evidenceTree(exec, files)}\t${directoryOf(commit)}`
  const input = [...kept, subtree].map((row) => `${row}\0`).join('')
  const tree = (await exec(['git', 'mktree', '-z'], GIT_NEXT, { input })).trim()
  if (tip !== '') {
    const tipTree = await exec(['git', 'rev-parse', `${tip}^{tree}`], GIT_NEXT)
    if (tipTree.trim() === tree) return tip
  }
  const parents = tip === '' ? [] : ['-p', tip]
  const message = `Verification evidence for ${commit}`
  const evidenceCommit = (
    await exec(['git', 'commit-tree', tree, ...parents, '-m', message], GIT_NEXT)
  ).trim()
  await exec(
    ['git', 'push', '--quiet', '--no-follow-tags', 'origin', `${evidenceCommit}:${ref}`],
    ORIGIN_NEXT,
  )
  return evidenceCommit
}

const editBody = async (
  exec: Exec,
  pr: number,
  { body, slug }: PullRequest,
  block: string[],
): Promise<boolean> => {
  const updated = withBlock(body, block)
  if (updated === body) return false
  const scratch = await mkdtemp(join(tmpdir(), 'oct-verify-body-'))
  try {
    const file = join(scratch, 'body.md')
    await writeFile(file, updated)
    await exec(['gh', 'pr', 'edit', String(pr), '-R', slug, '--body-file', file], GH_NEXT)
    return true
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

export const publish = async (repo: string, evidenceDir: string, pr: number) => {
  const exec = execIn(repo)
  const commit = await headOf(exec)
  const pullRequest = await readPullRequest(exec, pr, commit)
  const recorded = await readEntries(evidenceDir)
  const entries = provingEntries(recorded, commit, repo)
  const files = new Map<string, string | Buffer>()
  for (const capture of latestCaptures(entries)) {
    files.set(capture.file, await readCapture(evidenceDir, capture))
  }
  const screenshots = [...files.keys()]
  files.set(TRANSCRIPT, entries.map(toLine).join(''))

  const evidenceBranch = `evidence/pr-${pr}`
  const evidenceCommit = await pushEvidence(exec, evidenceBranch, commit, files)
  const { slug, url } = pullRequest
  const evidence: Evidence = { slug, commit, evidenceCommit, entries, files: screenshots }
  const bodyUpdated = await editBody(exec, pr, pullRequest, proofBlock(evidence))
  return {
    ok: true,
    commit,
    evidenceBranch,
    evidenceCommit,
    screenshots,
    transcript: {
      published: entries.length,
      failed: entries.filter((entry) => !entry.ok).length,
      ignored: recorded.commands.length - entries.length,
    },
    bodyUpdated,
    prUrl: url,
  }
}
