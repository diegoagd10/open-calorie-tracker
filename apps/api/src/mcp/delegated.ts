import type { IssuerConfig } from '../config/oauth.js'
import { NotFoundException } from '@nestjs/common'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import {
  createFoodEntrySchema,
  servingSizeSchema,
  ENTRY_NOT_FOUND_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  INSUFFICIENT_SCOPE_MESSAGE,
} from '@open-calorie-tracker/shared'
import { z } from 'zod'
import type { OAuthActor, Permission } from '../auth/policy/actors.js'
import {
  allowsDelegatedTool,
  appendPermissions,
  resourceChallenge,
} from '../auth/policy/delegated.js'
import type { DailyLogService } from '../daily-log/daily-log.service.js'
import { dayQuerySchema } from '../daily-log/day.js'
import type { FoodEntriesService } from '../food-entries/food-entries.service.js'

const errorOf = (text: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text }],
})

const tool = <S extends z.ZodType>(
  name: string,
  description: string,
  input: S,
  scopes: Permission[],
  run: (input: z.output<S>) => Promise<Record<string, unknown>>,
) => {
  const securitySchemes = [{ type: 'oauth2', scopes }]
  const descriptor = {
    name,
    description,
    inputSchema: z.toJSONSchema(input, { io: 'input' }) as { type: 'object' },
    securitySchemes,
    _meta: { securitySchemes },
    annotations: {
      readOnlyHint: !scopes.includes('meals:append'),
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  }
  const invoke = async (args: unknown): Promise<CallToolResult> => {
    const parsed = input.safeParse(args)
    if (!parsed.success) return errorOf('Invalid tool arguments')
    try {
      const result = await run(parsed.data)
      return {
        structuredContent: result,
        content: [{ type: 'text', text: JSON.stringify(result) }],
      }
    } catch (error) {
      return errorOf(
        error instanceof NotFoundException ? ENTRY_NOT_FOUND_MESSAGE : GENERIC_ERROR_MESSAGE,
      )
    }
  }
  return { descriptor, scopes, invoke }
}

export const delegatedServer = (
  actor: OAuthActor,
  config: Pick<IssuerConfig, 'origin' | 'mode'>,
  dailyLog: DailyLogService,
  foodEntries: FoodEntriesService,
) => {
  const tools = [
    tool(
      'get_meals',
      'Food entries for one local calendar day, including calories and nutrients. Use an IANA time zone.',
      dayQuerySchema.strict(),
      ['meals:read'],
      async (day) => {
        const { entries } = await dailyLog.dailyLog(actor.userId, day)
        return { ...day, entries: entries.filter((entry) => entry.type === 'food') }
      },
    ),
    tool(
      'get_food_entry',
      'One of your food entries by ID, with calories and nutrients per serving.',
      z.strictObject({ id: z.int().positive() }),
      ['meals:read'],
      async ({ id }) => ({ ...(await foodEntries.find(actor.userId, id)) }),
    ),
  ]
  if (config.mode === 'append') {
    tools.push(
      tool(
        'log_food',
        'Log a food entry once. Generate one requestId UUID per entry and reuse it for every retry. The first saved entry wins. The serving size is created if needed. Use calories (kcal) and nutrients per serving (sodium in mg, others in g). Quantity is 0.01 to 20 servings. Omit unknown nutrients. loggedAt defaults to now.',
        createFoodEntrySchema.omit({ servingSizeId: true }).extend({
          servingSize: servingSizeSchema.shape.name,
          requestId: createFoodEntrySchema.shape.requestId.unwrap(),
        }),
        appendPermissions,
        async (input) => ({ ...(await foodEntries.append(actor, input)) }),
      ),
    )
  }
  const server = new Server(
    { name: 'open-calorie-tracker', version: '0.0.1' },
    { capabilities: { tools: {} } },
  )
  const available = tools.filter(({ scopes }) => allowsDelegatedTool(actor, scopes))
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: available.map(({ descriptor }) => descriptor),
  }))
  server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
    const selected = available.find(({ descriptor }) => descriptor.name === params.name)
    if (selected) return selected.invoke(params.arguments)
    if (params.name !== 'log_food' || config.mode !== 'append') return errorOf('Tool unavailable')
    return {
      ...errorOf(INSUFFICIENT_SCOPE_MESSAGE),
      _meta: {
        'mcp/www_authenticate': [
          resourceChallenge(config.origin, appendPermissions) + ', error="insufficient_scope"',
        ],
      },
    }
  })
  return server
}
