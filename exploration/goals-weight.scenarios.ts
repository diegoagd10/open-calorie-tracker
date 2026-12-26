import { setDailyGoal } from '../app/(goals)/_lib/goals-actions.ts'
import { findWeight } from '../app/(weight)/_lib/weight.ts'
import { saveWeightGoal } from '../app/(weight)/_lib/weight-actions.ts'
import { database } from '../app/_shared/_lib/database.ts'
import { goalsOn } from '../app/_shared/_lib/goals.ts'
import { goalMeasure, goalType } from '../app/_shared/_lib/schema.ts'
import { logWeighIn } from '../app/_shared/_lib/weigh-in-actions.ts'
import { TODAY } from './day.ts'
import { succeeds } from './network.ts'
import type { Scenario } from './scenario.model.ts'
import { owner } from './stand-ins.ts'

const TOMORROW = '2026-12-29'

export const scenarios: Scenario[] = [
  {
    name: 'Goal card',
    rule: 'when the page says it is saved, that day has the amount it showed',
    run: async (choose, presses) => {
      const db = await database()
      await db.insert(goalMeasure).values({ name: 'calories' })
      await db.insert(goalType).values({ name: 'at_most' })
      for (let press = 1; press <= presses; press++) {
        const amount = choose('press', [1950, 2050])
        const day = amount === 1950 ? TODAY : TOMORROW
        const goal = { measure: 'calories', type: 'at_most', amount }
        if (!(await succeeds(setDailyGoal(day, goal)))) continue
        const saved = await goalsOn(owner.id, day)
        return saved.length === 1 && saved[0]?.amount === amount
          ? undefined
          : `The card showed ${amount}, and the day has ${saved.map((one) => one.amount).join(', ') || 'nothing'}`
      }
      return undefined
    },
  },
  {
    name: 'Save weight',
    rule: 'when the page says it is saved, the day has that weight once',
    run: async (choose, presses) => {
      for (let press = 1; press <= presses; press++) {
        const weight = choose('the ruler shows', [180, 179.9])
        if (!(await succeeds(logWeighIn(TODAY, weight)))) continue
        const { weighIns } = await findWeight(owner.id)
        return weighIns.length === 1 && weighIns[0]?.weight === weight
          ? undefined
          : `The page showed ${weight}, and the log has ${weighIns.map((one) => one.weight).join(', ') || 'nothing'}`
      }
      return undefined
    },
  },
  {
    name: 'Save start and goal',
    rule: 'when the page says it is saved, the start and the goal are the ones it showed',
    run: async (choose, presses) => {
      for (let press = 1; press <= presses; press++) {
        const [start, goal] = choose('type', ['180 to 170', '182 to 168']).split(' to ').map(Number)
        if (start === undefined || goal === undefined) return 'Type two weights'
        if (!(await succeeds(saveWeightGoal(TODAY, start, goal)))) continue
        const { weighIns, goalWeight } = await findWeight(owner.id)
        return weighIns.length === 1 && weighIns[0]?.weight === start && goalWeight === goal
          ? undefined
          : `The page showed ${start} to ${goal}, and the log has ${weighIns.map((one) => one.weight).join(', ')} to ${goalWeight}`
      }
      return undefined
    },
  },
]
