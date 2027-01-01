import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const files = execFileSync('git', ['ls-files', '-z', '--', '*.md'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const links =
  /(?:\[[^\]\n]*\]\(\s*|^ {0,3}\[[^\]\n]+\]:\s*)(?:<([^>]+)>|((?:[^\s()]|\([^()\n]*\))+))/gm
const failures: string[] = []

for (const file of files) {
  const source = readFileSync(file, 'utf8')
    .replace(/^ {0,3}(`{3,}|~{3,}).*\n[\s\S]*?(?:^ {0,3}\1[ \t]*$|(?![\s\S]))/gm, '')
    .replace(/<!--[\s\S]*?-->|(`+)[^`\n]*\1/g, '')
  for (const [, quoted, bare] of source.matchAll(links)) {
    const path = (quoted ?? bare ?? '').split(/[?#]/)[0]
    if (!path || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)) continue
    let target: string
    try {
      target = join(path.startsWith('/') ? '.' : dirname(file), decodeURIComponent(path))
    } catch {
      failures.push(`${file} has an invalid link to ${path}`)
      continue
    }
    if (target === '..' || target.startsWith('../') || !existsSync(target))
      failures.push(`${file} points to missing path ${path}`)
  }
}

if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
console.log(`Checked links in ${files.length} Markdown files.`)
