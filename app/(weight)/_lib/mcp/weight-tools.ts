import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { answerTool } from '../../../_shared/_lib/answer-tool'
import type { OutsideAccess } from '../../../_shared/_lib/outside-access.model'
import { CHANGES, READS, date } from '../../../_shared/_lib/tool-inputs'
import { ToolRefusal } from '../../../_shared/_lib/tool-refusal'
import { Pounds, saveWeighIn } from '../../../_shared/_lib/weigh-ins'
import { findWeight, saveGoalWeight } from '../weight'

const FIRST_TIME_ZONE = 'Pacific/Kiritimati'

const WeighIn = z.object({ date: z.string(), weight: z.number() })
const known = z.number().nullable()

const difference = (from: number, to: number): number => Math.round((from - to) * 100) / 100

export const registerWeightTools = (server: McpServer, { userId, scopes }: OutsideAccess): void => {
  if (scopes.includes('weight:read'))
    server.registerTool(
      'get_weight_log',
      {
        title: 'See weight',
        description:
          'Lists the weigh-ins from a day on, in pounds, with the starting weight, the goal and what is left.',
        inputSchema: z.object({ from: date }),
        outputSchema: z.object({
          weighIns: WeighIn.array(),
          startingWeight: known.describe('The first weigh-in ever'),
          goalWeight: known,
          lost: known,
          toGo: known,
        }),
        annotations: { ...READS, readOnlyHint: true },
      },
      ({ from }) =>
        answerTool(async () => {
          const { weighIns, goalWeight = null } = await findWeight(userId)
          const first = weighIns[0]
          const last = weighIns.at(-1)
          return {
            weighIns: weighIns.filter((one) => one.date >= from),
            startingWeight: first?.weight ?? null,
            goalWeight,
            lost: first && last ? difference(first.weight, last.weight) : null,
            toGo: last && goalWeight !== null ? difference(last.weight, goalWeight) : null,
          }
        }),
    )
  if (scopes.includes('weight:write'))
    server.registerTool(
      'log_weigh_in',
      {
        title: 'Log a weigh-in',
        description:
          'Saves the weight of one day, in pounds. A second one on the same day replaces the first. The user said the weight, so do not ask again.',
        inputSchema: z.object({ date, weight: Pounds }),
        outputSchema: WeighIn,
        annotations: CHANGES,
      },
      (weighIn) =>
        answerTool(async () => {
          if (weighIn.date > Temporal.Now.plainDateISO(FIRST_TIME_ZONE).toString())
            throw new ToolRefusal('This day has not come yet.')
          await saveWeighIn(userId, weighIn.date, weighIn.weight)
          return weighIn
        }),
    )
  if (scopes.includes('goals:write'))
    server.registerTool(
      'set_weight_goal',
      {
        title: 'Change the weight goal',
        description:
          'Changes the weight the user wants to reach, in pounds. The weigh-ins stay the same. Show the goal before and after, and call this only after the user said yes.',
        inputSchema: z.object({ goalWeight: Pounds }),
        outputSchema: z.object({ goalWeight: z.number() }),
        annotations: CHANGES,
      },
      (goal) =>
        answerTool(async () => {
          const [first] = (await findWeight(userId)).weighIns
          if (first && goal.goalWeight >= first.weight)
            throw new ToolRefusal(`The goal must be below the starting weight, ${first.weight} lb.`)
          await saveGoalWeight(userId, goal.goalWeight)
          return goal
        }),
    )
}
