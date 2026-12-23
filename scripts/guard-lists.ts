import { readFileSync } from 'node:fs'
import guards from './guard-files.json' with { type: 'json' }

const lists = [
  { file: '.claude/settings.json', entry: (guard: string): string => `"Edit(/${guard})"` },
  { file: '.codex/config.toml', entry: (guard: string): string => `"${guard}" = "read"` },
]

const missing = lists.flatMap(({ file, entry }) => {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim().replace(/,$/, ''))
  return guards
    .map(entry)
    .filter((line) => !lines.includes(line))
    .map((line) => `${file}: add ${line}`)
})

if (missing.length > 0) {
  console.error('An agent can edit guard files listed in scripts/guard-files.json:')
  for (const line of missing) console.error(`  - ${line}`)
  process.exit(1)
}

console.log(`Claude and Codex cannot edit any of the ${guards.length} guard entries.`)
