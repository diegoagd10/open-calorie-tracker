import { execFileSync } from 'node:child_process'
import type { Losses, Promised } from './lost-tests.model.ts'
import { inventoryOf } from './test-inventory.ts'

const APPROVAL = 'test-removal-approved'

const head = process.argv[2] ?? 'HEAD'
const base = execFileSync('git', ['merge-base', process.argv[3] ?? 'origin/main', head], {
  encoding: 'utf8',
}).trim()

const before = inventoryOf(base)
const after = inventoryOf(head)
const idsBefore = new Set(before.promises.map(({ id }) => id))
const added = after.promises.filter(({ id }) => !idsBefore.has(id))

const without = (from: string[], less: string[]): string[] => {
  const left = [...less]
  return from.filter((one) => {
    const index = left.indexOf(one)
    if (index < 0) return true
    left.splice(index, 1)
    return false
  })
}

const wordsOf = ({ id }: Promised): string[] => [
  ...new Set((id.split(' > ').at(-1) ?? '').toLowerCase().match(/\w+/g)),
]

function sameTitle(one: Promised, other: Promised): boolean {
  const [few = [], many = []] = [wordsOf(one), wordsOf(other)].sort((a, b) => a.length - b.length)
  const common = few.filter((word) => many.includes(word)).length
  return few.length >= 4 && common >= few.length * 0.9 && few.length >= many.length * 0.7
}

const keepsEveryCheck = (old: Promised, one: Promised): boolean =>
  old.checks.length > 0 && !without(old.checks, one.checks).length

const keepsItsTitle = (old: Promised, one: Promised): boolean =>
  one.checks.length >= old.checks.length && one.exact >= old.exact && sameTitle(one, old)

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
  const dropped: string[] = []
  for (const name of new Set(
    before.helpers.filter(({ checks }) => checks).map(({ name }) => name),
  )) {
    const now = after.helpers.filter((helper) => helper.name === name)
    if (now.length && now.every(({ checks }) => !checks))
      broken.push(`${name}() checks nothing now`)
  }

  for (const old of before.promises) {
    const now = successors.get(old.id)
    if (!now) {
      dropped.push(`Deleted: ${old.id}`)
      continue
    }
    if (old.off) continue
    const gone = without(old.checks, now.checks)
    const mayNotRun = without(now.written, now.checks)
    const unsure = gone.find((check) => mayNotRun.includes(check))
    const title = `${now.id} (${now.place})`
    if (now.off) broken.push(`${title}: ${now.off}`)
    else if (old.checks.length && !now.checks.length) broken.push(`${title}: it checks nothing now`)
    else if (unsure) broken.push(`${title}: it can end without running ${unsure}`)
    else if (now.earlyEnds > old.earlyEnds)
      broken.push(`${title}: it has a new way to end without checking`)
    else if (now.checks.length < old.checks.length || now.exact < old.exact)
      dropped.push(
        [
          `Checks less: ${title}`,
          ...gone.map((check) => `    - ${check}`),
          ...without(now.checks, old.checks).map((check) => `    + ${check}`),
        ].join('\n    '),
      )
    else if (now.cases < old.cases)
      dropped.push(`Checks less: ${title}: it ran for ${old.cases} cases, now ${now.cases}`)
  }
  return { broken, dropped }
}

const { broken, dropped } = compare()

if (broken.length) {
  console.error('These tests pass without checking what they say. Fix each one or delete it:')
  for (const line of broken) console.error(`  - ${line}`)
  console.error('No label approves this.')
}
if (dropped.length) {
  console.log('The app would stop promising what these tests check. The owner decides:')
  for (const line of dropped) console.log(`  - ${line}`)
}

const approved = process.env.REMOVAL_APPROVED
if (dropped.length && approved === undefined)
  console.log(`On GitHub this waits for the owner to add the label ${APPROVAL}.`)
if (dropped.length && approved === 'true') console.log(`The owner added ${APPROVAL} for ${head}.`)
if (dropped.length && approved === 'false')
  console.error(
    `Only the owner approves this, by adding the label ${APPROVAL} on GitHub.` +
      ' The approval covers one commit: after a new push, remove the label and add it again.',
  )
if (!broken.length && !dropped.length)
  console.log(
    `Lost tests check passed: all ${before.promises.length} tests and scenarios still check what they did.`,
  )

process.exitCode = broken.length || (dropped.length && approved === 'false') ? 1 : 0
