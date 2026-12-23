import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { AcceptedVulnerabilities } from './accepted-vulnerabilities.model.ts'
import { AuditReport } from './audit-report.model.ts'

const acceptedFile = 'accepted-vulnerabilities.json'
const longestAcceptanceInDays = 14
const shortestReason = 20
const fewestPackages = 100
const maliciousCode = 'CWE-506'

function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
}

function readReport(): AuditReport | undefined {
  for (const attempt of [1, 2]) {
    const audit = spawnSync('pnpm', ['audit', '--json', '--audit-level', 'info'], {
      encoding: 'utf8',
      timeout: 15_000,
      maxBuffer: 64 * 1024 * 1024,
    })
    try {
      return AuditReport.parse(
        JSON.parse(audit.stdout, (key: string, value: AuditReport['advisories']): typeof value =>
          key === 'advisories' ? Object.values(value) : value,
        ),
      )
    } catch {
      console.error(`Attempt ${attempt} of 2: npm's vulnerability service gave no usable answer.`)
      if (audit.stderr) console.error(audit.stderr.trim())
    }
  }
  return undefined
}

if (/^\s*["']?audit(Config|Level)?["']?\s*:/m.test(readFileSync('pnpm-workspace.yaml', 'utf8'))) {
  console.error('pnpm-workspace.yaml has audit settings, which can hide vulnerabilities forever.')
  console.error(`Remove them and use ${acceptedFile}, where each entry has an end date.`)
  process.exit(1)
}

const report = readReport()
if (!report) {
  if (process.env.CI) {
    console.error('The check could not run, so CI fails. Run the job again later.')
    process.exit(1)
  }
  console.error('WARNING: vulnerabilities were not checked here. CI checks them before the merge.')
  process.exit(0)
}

const packages = report.metadata.totalDependencies
if (packages < fewestPackages) {
  console.error(`Only ${packages} packages were checked, so pnpm did not read the whole lockfile.`)
  process.exit(1)
}

const { accepted } = AcceptedVulnerabilities.parse(JSON.parse(readFileSync(acceptedFile, 'utf8')))
const problems: string[] = []

for (const entry of accepted) {
  const affects = report.advisories.some(
    (advisory) =>
      advisory.github_advisory_id === entry.id && advisory.module_name === entry.package,
  )
  if (!affects) {
    problems.push(`${entry.id} in ${entry.package} is gone. Remove it from ${acceptedFile}.`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.until) || entry.until > day(longestAcceptanceInDays)) {
    problems.push(
      `${entry.id} needs an end date like ${day(longestAcceptanceInDays)}, which is also the latest allowed.`,
    )
  }
  if (entry.reason.trim().length < shortestReason) {
    problems.push(`${entry.id} needs a reason that explains why the app is safe meanwhile.`)
  }
}

for (const advisory of report.advisories) {
  const malware = advisory.cwe?.split(', ').includes(maliciousCode)
  const entry = accepted.find(
    (candidate) =>
      candidate.id === advisory.github_advisory_id && candidate.package === advisory.module_name,
  )
  if (entry && entry.until >= day(0) && !malware && !advisory.patched_versions) continue

  const usedBy = advisory.findings.every((finding) => finding.dev) ? 'development' : 'production'
  let fix = `Fix: use ${advisory.module_name} ${advisory.patched_versions}. Update the package that brings it, or run "pnpm audit --fix" and "pnpm install".`
  if (malware) {
    fix =
      'This version is malware and cannot be accepted. Remove it and replace every secret this machine could read.'
  } else if (!advisory.patched_versions) {
    fix = `No fix is published. Replace the package, or accept it in ${acceptedFile} for up to ${longestAcceptanceInDays} days.`
  }
  problems.push(
    [
      `${advisory.severity.toUpperCase()} ${advisory.module_name} (${usedBy}): ${advisory.title}`,
      `  ${advisory.url}`,
      `  Path: ${advisory.findings[0]?.paths[0] ?? 'unknown'}`,
      ...(entry ? [`  Accepted until ${entry.until}.`] : []),
      `  ${fix}`,
    ].join('\n'),
  )
}

if (problems.length > 0) {
  console.error(problems.join('\n\n'))
  console.error(
    `\n${problems.length} to resolve. Fix them here, even if this change did not touch dependencies.`,
  )
  process.exit(1)
}
console.log(
  `No open vulnerabilities in ${packages} packages. Accepted for now: ${accepted.length}.`,
)
