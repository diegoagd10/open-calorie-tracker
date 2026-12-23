import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const claudeSkills = '.claude/skills'
const agentsSkills = '.agents/skills'
const expectedLink = '../.agents/skills'

const problems: string[] = []

function skillNames(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => existsSync(join(dir, name, 'SKILL.md')))
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort()
}

const claudeSkillsStat = lstatSync(claudeSkills, { throwIfNoEntry: false })

if (claudeSkillsStat) {
  if (!claudeSkillsStat.isSymbolicLink()) {
    problems.push(
      `${claudeSkills} is a real folder. It must be a symlink to ${agentsSkills} so Claude and Codex read the same skills: ` +
        `move its skills into ${agentsSkills}, delete it, and run: ln -s ${expectedLink} ${claudeSkills}`,
    )
  } else if (readlinkSync(claudeSkills) !== expectedLink) {
    problems.push(`${claudeSkills} points to ${readlinkSync(claudeSkills)}, not ${expectedLink}.`)
  }
} else if (skillNames(agentsSkills).length > 0) {
  problems.push(
    `${claudeSkills} is missing, so Claude can't see the skills. Run: ln -s ${expectedLink} ${claudeSkills}`,
  )
}

const claudeNames = new Set(skillNames(claudeSkills))
const agentsNames = new Set(skillNames(agentsSkills))

for (const name of new Set([...claudeNames, ...agentsNames])) {
  if (!agentsNames.has(name)) {
    problems.push(
      `Skill "${name}" is only in ${claudeSkills}, so Codex can't see it. Move it to ${agentsSkills}/${name}.`,
    )
    continue
  }
  if (!claudeNames.has(name)) {
    problems.push(`Skill "${name}" is only in ${agentsSkills}, so Claude can't see it.`)
    continue
  }
  const claudeFiles = filesUnder(join(claudeSkills, name))
  const agentsFiles = filesUnder(join(agentsSkills, name))
  for (const file of new Set([...claudeFiles, ...agentsFiles])) {
    const a = join(claudeSkills, name, file)
    const b = join(agentsSkills, name, file)
    if (!existsSync(a) || !existsSync(b) || !readFileSync(a).equals(readFileSync(b))) {
      problems.push(`Skill "${name}" differs between ${claudeSkills} and ${agentsSkills}: ${file}`)
    }
  }
}

const required = [
  'dstack',
  'd-in-your-own-words',
  'd-how',
  'd-why',
  'd-research',
  'd-prototype',
  'd-design',
  'd-implement',
  'd-verify',
  'd-review',
  'd-pr',
]
const catalog: string[] = []
for (const name of required) {
  if (!agentsNames.has(name)) problems.push(`Missing required command /${name}`)
}

for (const name of [...agentsNames].sort()) {
  const folder = join(agentsSkills, name)
  const file = join(folder, 'SKILL.md')
  const source = readFileSync(file, 'utf8')
  const header = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)?.[1] ?? ''
  const description = header.match(/^description: +(.+)$/m)?.[1]?.trim()
  if (!header.split(/\r?\n/).includes(`name: ${name}`) || !description) {
    problems.push(`${file} needs a matching name and a one-line description`)
  }
  if (required.includes(name)) {
    const manual = name !== 'd-pr' && name !== 'd-verify'
    const policy = join(folder, 'agents/openai.yaml')
    const explicit =
      existsSync(policy) &&
      /^ +allow_implicit_invocation: false$/m.test(readFileSync(policy, 'utf8'))
    if (manual !== /^disable-model-invocation: true$/m.test(header) || manual !== explicit) {
      problems.push(`${file} has inconsistent invocation settings for Claude or Codex`)
    }
    if (!source.includes('](../../references/composition.md)')) {
      problems.push(`${file} must link the shared composition rules`)
    }
  }
  if (name !== 'dstack') catalog.push(`/${name} — ${description} (${file})`)
}

const coordinator = join(agentsSkills, 'dstack/SKILL.md')
if (
  existsSync(coordinator) &&
  !readFileSync(coordinator, 'utf8').includes('scripts/skills-in-sync.ts --catalog')
) {
  problems.push('The coordinator must discover local commands through --catalog')
}
const documents = [
  'AGENTS.md',
  'CLAUDE.md',
  ...filesUnder('.agents')
    .filter((file) => file.endsWith('.md'))
    .map((file) => join('.agents', file)),
]
for (const file of documents) {
  const source = readFileSync(file, 'utf8')
  if (
    (file === 'AGENTS.md' || file === 'CLAUDE.md') &&
    !source.includes('](.agents/skills/d-in-your-own-words/SKILL.md)')
  ) {
    problems.push(`${file} needs the confirmation entry point`)
  }
  if (file === join(agentsSkills, 'd-prototype/SKILL.md')) {
    for (const method of ['visual', 'measurement', 'systems']) {
      if (!source.includes(`](playbooks/${method}.md)`))
        problems.push(`${file} must link ${method}`)
    }
  }
  const paths = new Set<string>()
  for (const [, target] of source.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (!target || /^(?:[a-z]+:|#)/i.test(target)) continue
    paths.add(join(dirname(file), target.replace(/#.*$/, '')))
  }
  for (const [target] of source.matchAll(/\.agents\/(?:skills|references|evals)\/[\w./-]+\.md\b/g))
    paths.add(target)
  for (const target of paths) {
    if (!lstatSync(target, { throwIfNoEntry: false })?.isFile())
      problems.push(`${file} points to missing file ${target}`)
  }
}

if (problems.length === 0 && process.argv.includes('--catalog')) {
  console.log(catalog.join('\n'))
  process.exit(0)
}

if (problems.length === 0) {
  console.log(
    `Skills in sync for Claude and Codex: ${[...agentsNames].sort().join(', ') || 'none'}.`,
  )
  process.exit(0)
}

for (const problem of problems) console.log(`- ${problem}`)
console.log(
  `\nSkills must work for both Claude (${claudeSkills}) and Codex (${agentsSkills}). ` +
    `Keep every skill in ${agentsSkills}; ${claudeSkills} is a symlink to it.`,
)
process.exit(1)
