import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { answerTool } from '../../../_shared/_lib/answer-tool'
import { goalsOn } from '../../../_shared/_lib/goals'
import type { OutsideAccess } from '../../../_shared/_lib/outside-access.model'
import { CHANGES, READS, date } from '../../../_shared/_lib/tool-inputs'
import { saveDailyGoal } from '../daily-goals'
import { GoalAmount } from '../goal-amount'

const Goal = z.object({
  measure: z
    .enum(['calories', 'water', 'protein', 'carbohydrate', 'fat', 'fiber', 'sugar', 'sodium'])
    .describe('Calories in kcal, water in fl oz, sodium in mg, the rest in grams'),
  type: z.enum(['at_least', 'at_most', 'not_tracked']),
  amount: GoalAmount,
})

export const registerGoalTools = (server: McpServer, { userId, scopes }: OutsideAccess): void => {
  if (scopes.includes('goals:read'))
    server.registerTool(
      'get_goals',
      {
        title: 'See goals',
        description:
          'Reads the daily goals that count on a day. A measure without a goal is left out.',
        inputSchema: z.object({ date }),
        outputSchema: z.object({ goals: Goal.array() }),
        annotations: { ...READS, readOnlyHint: true },
      },
      (day) => answerTool(async () => ({ goals: await goalsOn(userId, day.date) })),
    )
  if (!scopes.includes('goals:write')) return
  server.registerTool(
    'set_daily_goal',
    {
      title: 'Change a daily goal',
      description:
        'Changes one daily goal from a day on. Earlier days keep the goal they had. Use not_tracked to stop following it. Show the goal before and after, and call this only after the user said yes.',
      inputSchema: z.object({ startDate: date, ...Goal.shape }),
      outputSchema: Goal,
      annotations: CHANGES,
    },
    ({ startDate, ...goal }) =>
      answerTool(async () => await saveDailyGoal(userId, startDate, goal)),
  )
}
