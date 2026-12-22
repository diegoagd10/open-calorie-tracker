import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const wanted = Object.fromEntries(
  [...readFileSync('mise.toml', 'utf8').matchAll(/^(\w+)\s*=\s*"([^"]+)"/gm)].map(
    ([, tool, version]) => [tool, version],
  ),
)

const running: Record<string, string> = {
  node: process.versions.node,
  pnpm: execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim(),
}

const matches = (want: string, got: string): boolean => got === want || got.startsWith(`${want}.`)

const mismatches = Object.entries(running).filter(
  ([tool, got]) => !matches(wanted[tool] ?? '', got),
)

if (mismatches.length > 0) {
  console.error('Tool versions differ from mise.toml:')
  for (const [tool, got] of mismatches)
    console.error(`  - ${tool} ${got} is running, mise.toml asks for ${wanted[tool]}`)
  console.error('Locally, run `mise install`.')
  console.error('In Claude Code Cloud, check the SessionStart hook.')
  console.error('In Codex Cloud, run `source .codex/activate.sh` in the same shell and retry.')
  process.exit(1)
}

console.log(`Tool versions match mise.toml: node ${running.node}, pnpm ${running.pnpm}.`)
