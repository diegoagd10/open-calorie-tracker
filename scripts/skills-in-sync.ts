import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { join, relative } from 'node:path'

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
