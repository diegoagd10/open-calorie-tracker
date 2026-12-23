import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { replayPlan } from './graph.ts'
import type { BrokenCode, ModelRun, Rule } from '../save-once.model.ts'
import { checkModel, installTlc } from './tlc.ts'

const CODE = 'AnswerOnce'
const RULES: Rule[] = ['OneEntry', 'SameAnswer', 'NoResurrection', 'UsersApart']
const BROKEN_BY_RESTART = new Set<Rule>(['OneEntry', 'SameAnswer', 'NoResurrection'])
const BROKEN_DESIGNS: { design: string; rule: Rule }[] = [
  { design: 'NoMemory', rule: 'OneEntry' },
  { design: 'RememberWhenDone', rule: 'OneEntry' },
  { design: 'AnswerTheRetry', rule: 'SameAnswer' },
  { design: 'LookForTheEntry', rule: 'NoResurrection' },
  { design: 'KeyWithoutUser', rule: 'UsersApart' },
]
const REMEMBER = 'answers.set(key, running)'
const BROKEN_CODE: BrokenCode[] = [
  { name: 'NoMemory', file: 'answer-once.ts', from: REMEMBER, to: '' },
  {
    name: 'RememberWhenDone',
    file: 'answer-once.ts',
    from: REMEMBER,
    to: `void running.then(() => ${REMEMBER})`,
  },
  { name: 'KeyWithoutUser', file: 'private-route.ts', from: '{userId} $', to: '' },
]

const report = (passed: boolean, line: string): void => {
  console.log(`  ${passed ? 'PASS' : 'FAIL'}  ${line}`)
  if (!passed) process.exitCode = 1
}

const resultOf = (run?: ModelRun): string =>
  run?.broken ? `breaks: ${run.steps.join(', ')}` : `holds in all ${run?.states} states`

const work = mkdtempSync(join(tmpdir(), 'save-once-'))
process.env.DATABASE_URL = `file:${join(work, 'sqlite.db')}`

try {
  await installTlc()

  console.log('Model of the code while the server keeps running, 4 requests from 2 users')
  const running = await Promise.all(
    RULES.map((rule) => checkModel(work, { design: CODE, requests: 4, restarts: 0 }, [rule])),
  )
  for (const [index, rule] of RULES.entries()) {
    const run = running[index]
    report(!!run && !run.broken, `${rule} ${resultOf(run)}`)
  }

  console.log('\nModel of the code when the server restarts once, 3 requests from 2 users')
  const restarted = await Promise.all(
    RULES.map((rule) => checkModel(work, { design: CODE, requests: 3, restarts: 1 }, [rule])),
  )
  for (const [index, rule] of RULES.entries()) {
    const run = restarted[index]
    if (!BROKEN_BY_RESTART.has(rule)) report(!!run && !run.broken, `${rule} ${resultOf(run)}`)
    else if (run?.broken) console.log(`  KNOWN ${rule} ${resultOf(run)}`)
    else report(false, `${rule} now survives a restart. Remove it from BROKEN_BY_RESTART`)
  }

  console.log('\nBroken designs that the model must catch')
  const designs = await Promise.all(
    BROKEN_DESIGNS.map(({ design, rule }) =>
      checkModel(work, { design, requests: 3, restarts: 0 }, [rule]),
    ),
  )
  for (const [index, { design, rule }] of BROKEN_DESIGNS.entries()) {
    const run = designs[index]
    report(run?.broken === rule, `${design}: ${rule} ${resultOf(run)}`)
  }

  console.log('\nReplay on the real API and SQLite, 3 requests from 2 users and one restart')
  const graph = join(work, 'graph.dot')
  await checkModel(work, { design: CODE, requests: 3, restarts: 1 }, [], graph)
  const plan = replayPlan(readFileSync(graph, 'utf8'))
  const { replay } = await import('./replay.ts')
  const mismatch = await replay(plan)
  report(
    !mismatch,
    mismatch
      ? `the code differs from the model after ${mismatch.steps.join(', ')}`
      : `the code did the same as the model in all ${plan.edges} steps, on ${plan.paths.length} paths`,
  )
  if (mismatch) {
    for (const [name, state] of Object.entries({ model: mismatch.model, code: mismatch.real }))
      console.log(`        ${name} ${JSON.stringify(state)}`)
  } else {
    console.log('\nBroken copies of the real code that the replay must catch')
    for (const broken of BROKEN_CODE) {
      const caught = await replay(plan, broken)
      report(
        !!caught,
        caught
          ? `${broken.name} in ${broken.file} differs after ${caught.steps.join(', ')}`
          : `${broken.name} in ${broken.file} was not caught`,
      )
    }
  }

  console.log(
    '\nNot checked: an answer is forgotten after 10 minutes or 1000 newer requests. A later retry can then save again, as after a restart.',
  )
} finally {
  rmSync(work, { recursive: true, force: true })
}
