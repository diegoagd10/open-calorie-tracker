import { globSync } from 'node:fs'
import { changes, startEmpty } from './app.ts'
import { connect, explored } from './network.ts'
import type { Choose, Exploration, Scenario } from './scenario.model.ts'

const PRESSES = 4

const explore = async ({ run }: Scenario): Promise<Exploration> => {
  const found: Exploration = { orders: 0, broken: 0, shortest: undefined }
  let path: { picked: number; of: number }[] = []
  do {
    const steps: string[] = []
    const choose: Choose = <Option extends string | number | boolean>(
      what: string,
      options: readonly Option[],
    ): Option => {
      const step = (path[steps.length] ??= { picked: 0, of: options.length })
      const option = options[step.picked]
      if (option === undefined || step.of !== options.length)
        throw new Error(`The same choices led to a different step: ${steps.join(' > ')}`)
      steps.push(`${what}: ${option}`)
      return option
    }
    await startEmpty()
    connect(choose)
    const problem = await run(choose, PRESSES)
    found.orders++
    if (problem) {
      found.broken++
      if (!found.shortest || steps.length < found.shortest.steps.length)
        found.shortest = { steps, problem }
    }
    path = path.slice(0, path.findLastIndex(({ picked, of }) => picked + 1 < of) + 1)
    const last = path.at(-1)
    if (last) last.picked++
  } while (path.length)
  return found
}

let failed = false
for (const file of globSync('exploration/*.scenarios.ts').sort()) {
  console.log(file)
  const { scenarios }: { scenarios: Scenario[] } = await import(`../${file}`)
  for (const scenario of scenarios) {
    const { orders, broken, shortest } = await explore(scenario)
    const result = `${scenario.name}: ${scenario.rule}. ${orders} orders, ${broken} break it`
    console.log(`  ${shortest ? 'FAIL' : 'PASS'}  ${result}`)
    if (!shortest) continue
    failed = true
    for (const [index, step] of shortest.steps.entries())
      console.log(`        ${index + 1}. ${step}`)
    console.log(`        ${shortest.problem}`)
  }
}
for (const change of changes.filter((name) => !explored.has(name))) {
  failed = true
  console.log(`FAIL  ${change} has no scenario in exploration/`)
}
process.exitCode = failed ? 1 : 0
