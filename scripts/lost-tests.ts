import { execFileSync } from 'node:child_process'
import type { Difference, Dropped, Losses, Promised } from './lost-tests.model.ts'
import { inventoryOf, without } from './test-inventory.ts'

const APPROVAL = 'test-removal-approved'
const SHORTEST_REASON = 5
const ONLY_EXISTS = /^toBe(?:Visible|Hidden|Attached|Defined|Truthy|InViewport|Enabled)$/

const head = process.argv[2] ?? 'HEAD'
const base = execFileSync('git', ['merge-base', process.argv[3] ?? 'origin/main', head], {
  encoding: 'utf8',
}).trim()

const before = inventoryOf(base)
const after = inventoryOf(head)
const idsBefore = new Set(before.promises.map(({ id }) => id))
const added = after.promises.filter(({ id }) => !idsBefore.has(id))

const wordsOf = ({ id }: Promised): string[] => [
  ...new Set((id.split(' > ').at(-1) ?? '').toLowerCase().match(/\w+/g)),
]

function sameTitle(one: Promised, other: Promised): boolean {
  const [few = [], many = []] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.length - b.length)
  const common = few.filter((word) => many.includes(word)).length
  return few.length >= 4 && common >= few.length * 0.9 && few.length >= many.length * 0.7
}

const isExact = (check: string): boolean =>
  !ONLY_EXISTS.test(check.match(/\.(\w+)\([^.]*\)$/)?.[1] ?? '')

const keepsEveryCheck = (old: Promised, one: Promised): boolean =>
  old.own.length > 0 && !without(old.own, [...one.own, ...one.hook]).length

const keepsItsTitle = (old: Promised, one: Promised): boolean =>
  one.own.length >= old.own.length &&
  one.own.filter(isExact).length >= old.own.filter(isExact).length &&
  sameTitle(one, old)

function difference(old: Promised, now: Promised): Difference {
  const ownLeft = without(old.own, now.own)
  const hookLeft = without(old.hook, now.hook)
  const ownNew = without(now.own, old.own)
  const hookNew = without(now.hook, old.hook)
  const ownGone = without(ownLeft, hookNew)
  const hookGone = without(hookLeft, ownNew)
  const ownGained = without(ownNew, hookLeft)
  const hookGained = without(hookNew, ownLeft)
  const sometimesGone = without(old.conditional, [...now.conditional, ...ownNew, ...hookNew])
  const sometimesGained = without(now.conditional, old.conditional)
  const gone = [...hookGone, ...ownGone]
  const gained = [...hookGained, ...ownGained]
  const loses = (from: string[], to: string[]): boolean =>
    from.length > to.length || from.filter(isExact).length > to.filter(isExact).length
  return {
    gone: [...gone, ...sometimesGone],
    gained,
    fewer:
      loses(ownGone, ownGained) || loses(gone, gained) || loses(sometimesGone, sometimesGained),
  }
}

const successors = new Map(
  after.promises.filter(({ id }) => idsBefore.has(id)).map((one) => [one.id, one]),
)
const free = new Set(added)
for (const continues of [keepsItsTitle, keepsEveryCheck])
  for (const old of before.promises) {
    if (successors.has(old.id)) continue
    const next = [...free].find((one) => !one.off && one.cases >= old.cases && continues(old, one))
    if (!next) continue
    successors.set(old.id, next)
    free.delete(next)
  }

function compare(): Losses {
  const broken = without(after.replacesExpect, before.replacesExpect).map(
    (file) => `${file} replaces expect, so its checks may never run`,
  )
  const dropped: Dropped[] = []
  const lost = new Set<string>()
  const mayNotRunNow = new Set<string>()
  const weakHelpers = new Set<string>()
  for (const old of before.promises) {
    const now = successors.get(old.id)
    if (!now) {
      dropped.push({ id: old.id, loss: `Deleted: ${old.id}` })
      continue
    }
    if (old.off) continue
    const { gone, gained, fewer } = difference(old, now)
    const mayNotRun = without(now.written, [...now.hook, ...now.own])
    if (fewer) for (const check of gone) lost.add(check)
    for (const check of without(old.strict, now.strict)) mayNotRunNow.add(check)
    const unsure = gone.find((check) => mayNotRun.includes(check))
    const title = `${now.id} (${now.place})`
    if (now.off) broken.push(`${title}: ${now.off}`)
    else if (old.own.length && !now.own.length && fewer)
      broken.push(`${title}: it checks nothing now`)
    else if (unsure) broken.push(`${title}: it can end without running ${unsure}`)
    else if (now.earlyEnds > old.earlyEnds)
      broken.push(`${title}: it has a new way to end without checking`)
    else if (fewer)
      dropped.push({
        id: now.id,
        loss: [
          `Checks less: ${title}`,
          ...gone.map((check) => `    - ${check}`),
          ...gained.map((check) => `    + ${check}`),
        ].join('\n    '),
      })
    else if (now.cases < old.cases)
      dropped.push({
        id: now.id,
        loss: `Checks less: ${title}: it ran for ${old.cases} cases, now ${now.cases}`,
      })
  }
  for (const { name, checks } of before.helpers) {
    const now = after.helpers.filter((helper) => helper.name === name)
    const emptied = now.length > 0 && now.every((helper) => !helper.checks.length)
    if (emptied && checks.some((check) => lost.has(check)))
      weakHelpers.add(`${name}() checks nothing now`)
    const skipped = checks.find(
      (check) =>
        mayNotRunNow.has(check) &&
        now.some((helper) => helper.written.includes(check)) &&
        !now.some((helper) => helper.checks.includes(check)),
    )
    if (skipped) weakHelpers.add(`${name}() can end without running ${skipped}`)
  }
  broken.push(...weakHelpers)
  return { broken, dropped }
}

const { broken, dropped } = compare()

if (broken.length) {
  console.error('These tests pass without checking what they say. Fix each one or delete it:')
  for (const line of broken) console.error(`  - ${line}`)
  console.error('No label approves this.')
}
const description = process.env.PULL_REQUEST_BODY?.replace(/<!--[\s\S]*?-->/g, '')
const reasons = (description?.split(/^## /m).find((part) => /^Removed tests\s/.test(part)) ?? '')
  .split('\n')
  .map((line) =>
    line
      .replace(/^\s*- /, '')
      .replaceAll('`', '')
      .trim(),
  )

function reasonFor(id: string): string | undefined {
  const groups = id.split(' > ')
  for (let size = groups.length; size > 0; size--) {
    const name = `${groups.slice(0, size).join(' > ').replaceAll('`', '')}:`
    const reason = reasons
      .find((line) => line.startsWith(name))
      ?.slice(name.length)
      .trim()
    if (reason && reason.split(/\s+/).length >= SHORTEST_REASON) return reason
  }
  return undefined
}

const unexplained = dropped.filter(({ id }) => !reasonFor(id))

if (dropped.length) {
  console.log('The app would stop promising what these tests check:')
  for (const { id, loss } of dropped) {
    console.log(`  - ${loss}`)
    if (description !== undefined) console.log(`    Reason: ${reasonFor(id) ?? 'missing'}`)
  }
}
if (unexplained.length) {
  console.log(
    'Restore each test, or say why the app no longer promises it. Write it in the pull request' +
      ` description, in at least ${SHORTEST_REASON} words, with the name of the test or of its group:`,
  )
  console.log('\n## Removed tests\n')
  for (const { id } of unexplained) console.log(`- \`${id.replaceAll('`', '')}\`: <reason>`)
  console.log()
}

const approved = process.env.REMOVAL_APPROVED === 'true'
if (dropped.length && description === undefined)
  console.log(`On GitHub this also waits for the owner to add the label ${APPROVAL}.`)
else if (unexplained.length)
  console.error('No label approves a test that is gone without a reason.')
else if (dropped.length && approved) console.log(`The owner added ${APPROVAL} for ${head}.`)
else if (dropped.length)
  console.error(
    `The owner decides if each reason holds, by adding the label ${APPROVAL} on GitHub.` +
      ' The approval covers one commit and the reasons it had: after a new push or an edit of the' +
      ' description, remove the label and add it again.',
  )
if (!broken.length && !dropped.length)
  console.log(
    `Lost tests check passed: all ${before.promises.length} tests and scenarios still check what they did.`,
  )

const waits =
  description !== undefined && dropped.length > 0 && (unexplained.length > 0 || !approved)
process.exitCode = broken.length || waits ? 1 : 0
