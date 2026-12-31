import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { GitHubEvent } from './github-event.model.ts'

const surfaces = [
  { heading: 'UI', changed: /^app\/.*\.(?:tsx|css)$/ },
  { heading: 'API', changed: /^(?:openapi\.yaml|app\/.*\/route\.ts)$/ },
  { heading: 'Terminal', changed: /^scripts\/.*\.(?:ts|sh)$/ },
]

const eventPath = process.env.GITHUB_EVENT_PATH
const pullRequest = eventPath
  ? GitHubEvent.parse(JSON.parse(readFileSync(eventPath, 'utf8'))).pull_request
  : undefined

if (!pullRequest) {
  console.log('Skipped: there is no pull request description to check here. CI checks it.')
} else {
  const { base, head } = pullRequest
  const files = execFileSync(
    'git',
    ['diff', '--name-only', '-z', '--diff-filter=d', `${base.sha}...${head.sha}`],
    { encoding: 'utf8' },
  ).split('\0')
  const body = (pullRequest.body ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, '')
  const verification = body.split(/^## /m).find((part) => /^Verification\s/.test(part)) ?? ''
  const sections = verification.split(/^### /m).slice(1)
  const failures: string[] = []
  const evidence = files.find((path) => path.startsWith('pr-evidence/'))
  if (evidence) {
    failures.push(
      `${evidence} is still in the PR. Commit its removal and link to the image commit.`,
    )
  }

  for (const { heading, changed } of surfaces) {
    const file = files.find((path) => changed.test(path))
    if (!file) continue
    const section = sections.find((part) => part.split('\n')[0]?.trim() === heading) ?? ''
    const urls = [...section.matchAll(/!\[[^\]]*\]\((https:[^\s)]+)|<img[^>]+src="(https:[^"]+)"/g)]
      .map((match) => match[1] ?? match[2])
      .filter((url) => url !== undefined)
    if (!urls.length) {
      failures.push(`${file} changed, but Verification has no image under "### ${heading}"`)
    }
    for (const url of urls) {
      const answer = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      const type = answer.headers.get('content-type') ?? 'nothing'
      if (!answer.ok || !type.startsWith('image/')) {
        failures.push(`${url} answers ${answer.status} with ${type}, not an image`)
      }
    }
  }

  failures.forEach((failure) => console.error(failure))
  if (failures.length) {
    console.error('See "Attach evidence" in .agents/skills/d-pr/SKILL.md')
    process.exitCode = 1
  } else {
    console.log('Every changed surface has an image in Verification.')
  }
}
