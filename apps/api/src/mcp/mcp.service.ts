import {
  BadGatewayException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  McpError,
  ErrorCode,
} from '@modelcontextprotocol/sdk/types.js'
import {
  type McpOperation,
  MCP_OPERATIONS,
  ENTRY_DELETED_MESSAGE,
  ENTRY_NOT_FOUND_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  INSUFFICIENT_SCOPE_MESSAGE,
  NUTRIENTS,
  PRODUCT_NOT_FOUND_MESSAGE,
  createFoodEntrySchema,
  createWaterEntrySchema,
  foodEntrySchema,
  servingSizeSchema,
  waterEntrySchema,
} from '@open-calorie-tracker/shared'
import { z } from 'zod'
import type { McpActor } from '../auth/policy/actors.js'
import type { IssuerConfig } from '../config/oauth.js'
import { operationsFor } from '../auth/policy/delegated.js'
import { DailyLogService } from '../daily-log/daily-log.service.js'
import { dayQuerySchema } from '../daily-log/day.js'
import { FoodEntriesService } from '../food-entries/food-entries.service.js'
import { ProductsService, barcodeSchema } from '../products/products.service.js'
import { ServingSizesService } from '../serving-sizes/serving-sizes.service.js'
import { WaterEntriesService } from '../water-entries/water-entries.service.js'
import {
  WeightEntriesService,
  logWeightSchema,
  weightHistoryQuerySchema,
} from '../weight-entries/weight-entries.service.js'

import { oauthDescriptor, deniedTool } from './delegated.js'

type Tool = {
  description: string
  input: z.ZodType
  run: (actor: McpActor, input: never) => Promise<object>
  notFound?: string
}

const tool = <S extends z.ZodType>(definition: {
  description: string
  input: S
  run: (actor: McpActor, input: z.output<S>) => Promise<object>
  notFound?: string
}): Tool => definition

const entryId = z.number().int().positive()

const foodFields = foodEntrySchema
  .omit({ servingSizeId: true })
  .extend({ servingSize: servingSizeSchema.shape.name })

const logFood = foodFields.extend({
  loggedAt: createFoodEntrySchema.shape.loggedAt,
  requestId: createFoodEntrySchema.shape.requestId,
})
const logFoodWithId = logFood.required({ requestId: true })

const IN_MG = NUTRIENTS.filter(({ unit }) => unit === 'mg')
  .map(({ key }) => key)
  .join(', ')

const UNITS = `Calories are in kcal, ${IN_MG} in mg, every other nutrient in g, and water in US fluid ounces.`

const RETRIES =
  'Give each new entry its own requestId, a UUID, and send the same one when you retry, so that the entry is logged once. After deletion, retries are rejected for 30 days. Do not retry a deleted entry.'

const textOf = (structured: object): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(structured) }],
  structuredContent: structured as Record<string, unknown>,
})

const errorOf = (message: string): CallToolResult => ({
  content: [{ type: 'text', text: message }],
  isError: true,
})

@Injectable()
export class McpService {
  private readonly tools: Record<McpOperation, Tool>

  constructor(
    dailyLog: DailyLogService,
    foodEntries: FoodEntriesService,
    waterEntries: WaterEntriesService,
    weightEntries: WeightEntriesService,
    servingSizes: ServingSizesService,
    products: ProductsService,
  ) {
    this.tools = {
      get_meals: tool({
        description:
          'Food entries for a local calendar day, including calories and nutrients. Use an IANA time zone.',
        input: dayQuerySchema.strict(),
        run: async ({ userId }, day) => {
          const { entries } = await dailyLog.dailyLog(userId, day)
          return { ...day, entries: entries.filter((entry) => entry.type === 'food') }
        },
      }),
      get_daily_log: tool({
        description: `The user's food and water entries, totals and daily goals for one calendar day in their time zone, newest entry first. ${UNITS}`,
        input: dayQuerySchema,
        run: ({ userId }, day) => dailyLog.dailyLog(userId, day),
      }),
      log_food: tool({
        description: `Logs a food the user ate, with its calories and nutrients per serving as the label prints them. Quantity is 0.01 to 20 servings inclusive, with up to two decimal places (0.5 for half a serving). Leave out the nutrients the label does not give. loggedAt is when they ate it, now when left out. ${RETRIES} ${UNITS}`,
        input: logFood,
        run: (actor, input) => foodEntries.append(actor, input),
      }),
      get_food_entry: tool({
        description: `One food entry, with its calories and nutrients per serving. ${UNITS}`,
        input: z.strictObject({ id: entryId }),
        run: ({ userId }, { id }) => foodEntries.find(userId, id),
      }),
      update_food_entry: tool({
        description: `Replaces every field of a food entry, per serving like log_food. The entry keeps the time it was logged at. ${UNITS}`,
        input: foodFields.extend({ id: entryId }),
        run: (actor, { id, ...input }) => foodEntries.replace(actor, id, input),
      }),
      delete_food_entry: tool({
        description: 'Deletes a food entry.',
        input: z.strictObject({ id: entryId }),
        run: async (actor, { id }) => {
          await foodEntries.remove(actor, id)
          return { id, deleted: true }
        },
      }),
      log_water: tool({
        description: `Logs water the user drank, in US fluid ounces (a glass is 8). loggedAt is when they drank it, now when left out. ${RETRIES}`,
        input: createWaterEntrySchema,
        run: (actor, input) => waterEntries.create(actor, input),
      }),
      get_water_entry: tool({
        description: 'One water entry, in US fluid ounces.',
        input: z.strictObject({ id: entryId }),
        run: ({ userId }, { id }) => waterEntries.find(userId, id),
      }),
      update_water_entry: tool({
        description:
          'Changes the amount of a water entry, in US fluid ounces. The entry keeps the time it was logged at.',
        input: waterEntrySchema.extend({ id: entryId }),
        run: (actor, { id, ...input }) => waterEntries.update(actor, id, input),
      }),
      delete_water_entry: tool({
        description: 'Deletes a water entry.',
        input: z.strictObject({ id: entryId }),
        run: async (actor, { id }) => {
          await waterEntries.remove(actor, id)
          return { id, deleted: true }
        },
      }),
      log_weight: tool({
        description:
          "Logs the user's weight in pounds, with at most one decimal, for a calendar day (YYYY-MM-DD) in their time zone: today when date is left out, or any past day. A day has one weight; logging it again replaces it.",
        input: logWeightSchema,
        run: (actor, input) => weightEntries.log(actor, input),
      }),
      get_weight_history: tool({
        description:
          "The user's weigh-ins in pounds from one calendar day to another (YYYY-MM-DD, both included, every day when left out), oldest first, each with its 7-day trend; their weight goal, or null; and the figures the Weight page shows: current weight, pounds lost and to go, and progress from 0 to 100, null when they need a weigh-in or a goal the user does not have.",
        input: weightHistoryQuerySchema,
        run: ({ userId }, query) => weightEntries.history(userId, query),
      }),
      list_serving_sizes: tool({
        description: "The user's serving sizes, alphabetically.",
        input: z.strictObject({}),
        run: async ({ userId }) => ({ servingSizes: await servingSizes.list(userId) }),
      }),
      create_serving_size: tool({
        description:
          'Adds a serving size, like "1 cup", or returns the one the user already has with that name regardless of case.',
        input: servingSizeSchema,
        run: async (actor, input) => (await servingSizes.findOrCreate(actor, input)).servingSize,
      }),
      get_product: tool({
        description: `Looks up a packaged food by its barcode in Open Food Facts. Its calories and nutrients come per serving as log_food takes them, or per "100 g" when Open Food Facts has no serving, and are null when it does not know them. ${UNITS}`,
        input: z.strictObject({ barcode: barcodeSchema }),
        run: (_actor, { barcode }) => products.find(barcode),
        notFound: PRODUCT_NOT_FOUND_MESSAGE,
      }),
    }
  }

  serverFor(actor: McpActor, config?: Pick<IssuerConfig, 'origin' | 'mode'>): Server {
    const server = new Server(
      { name: 'open-calorie-tracker', version: '0.0.1' },
      { capabilities: { tools: {} } },
    )
    const allowed = operationsFor(actor)
    const legacyKey = actor.kind === 'api-key' && !actor.operations
    const schemaFor = (name: McpOperation) =>
      name === 'log_food' && !legacyKey ? logFoodWithId : this.tools[name].input

    server.setRequestHandler(ListToolsRequestSchema, () => ({
      tools: allowed.map((name) => ({
        name,
        description: this.tools[name].description,
        inputSchema: z.toJSONSchema(schemaFor(name), { io: 'input' }) as { type: 'object' },
        ...(actor.kind === 'oauth' && oauthDescriptor(actor, name)),
      })),
    }))

    server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
      const name = allowed.find((candidate) => candidate === params.name)
      if (!name) {
        const known = MCP_OPERATIONS.find((candidate) => candidate === params.name)
        if (actor.kind === 'oauth' && config) return deniedTool(actor, config, known)
        if (!known || (legacyKey && known === 'get_meals')) {
          throw new McpError(ErrorCode.InvalidParams, `Unknown tool ${params.name}`)
        }
        return errorOf(INSUFFICIENT_SCOPE_MESSAGE)
      }
      const tool = this.tools[name]
      const parsed = schemaFor(name).safeParse(params.arguments ?? {})
      if (!parsed.success) {
        return errorOf(parsed.error.issues.map((issue) => issue.message).join('\n'))
      }

      try {
        return textOf(await tool.run(actor, parsed.data as never))
      } catch (error) {
        if (error instanceof GoneException) return errorOf(ENTRY_DELETED_MESSAGE)
        if (error instanceof NotFoundException) {
          return errorOf(tool.notFound ?? ENTRY_NOT_FOUND_MESSAGE)
        }
        if (error instanceof ForbiddenException) return errorOf(INSUFFICIENT_SCOPE_MESSAGE)
        if (error instanceof BadGatewayException || actor.kind === 'oauth')
          return errorOf(GENERIC_ERROR_MESSAGE)
        throw error
      }
    })

    return server
  }
}
