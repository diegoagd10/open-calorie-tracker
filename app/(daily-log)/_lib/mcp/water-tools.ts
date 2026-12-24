import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { answerOnce } from '../../../_shared/_lib/answer-once'
import { answerTool } from '../../../_shared/_lib/answer-tool'
import type { OutsideAccess } from '../../../_shared/_lib/outside-access.model'
import { WaterAmount, WaterEntry } from '../api/models'
import { dayRange } from '../day-range'
import { totalWater } from '../water'
import {
  createWaterEntry,
  findWaterEntries,
  findWaterEntry,
  removeWaterEntry,
  updateWaterEntry,
} from '../water-entries'

const NOT_FOUND = 'This entry does not exist'

const amount = WaterAmount.describe('US fluid ounces. A glass is 8.')
const id = z.int().positive().describe('The id of an entry from get_water_log or log_water')

const isTimeZone = (timeZone: string): boolean => {
  try {
    return Boolean(Temporal.Now.plainDateISO(timeZone))
  } catch {
    return false
  }
}

export const registerWaterTools = (server: McpServer, { userId, scopes }: OutsideAccess): void => {
  if (scopes.includes('water:read'))
    server.registerTool(
      'get_water_log',
      {
        title: 'See water',
        description: 'Lists the water logged in one day, newest first, and its total in fl oz.',
        inputSchema: z.object({
          date: z.iso.date().describe('The day to read, as YYYY-MM-DD'),
          timeZone: z
            .string()
            .refine(isTimeZone, 'Send an IANA time zone')
            .describe('The IANA time zone of the user, for example Europe/Paris'),
        }),
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      },
      (day) =>
        answerTool(async () => {
          const entries = await findWaterEntries(userId, dayRange(day))
          const total = totalWater(entries.map((entry) => entry.amount))
          return JSON.stringify({ entries, total })
        }),
    )
  if (!scopes.includes('water:write')) return
  server.registerTool(
    'log_water',
    {
      title: 'Log water',
      description: 'Logs water that the user drank just now.',
      inputSchema: z.object({
        amount,
        requestId: z
          .uuid()
          .describe('A new UUID for each drink. Repeat it only to retry the same call.'),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input) =>
      answerTool(async () => {
        const saved = await answerOnce(
          `${userId} ${input.requestId}`,
          async () => new Response(JSON.stringify(await createWaterEntry(userId, input))),
        )
        if (!saved.headers.has('Idempotency-Replayed')) return saved.text()
        const { id: savedId } = WaterEntry.parse(await saved.json())
        const entry = await findWaterEntry(userId, savedId)
        return entry && JSON.stringify(entry)
      }, NOT_FOUND),
  )
  const changes = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  }
  server.registerTool(
    'update_water_entry',
    {
      title: 'Change water',
      description: 'Changes the amount of an entry.',
      inputSchema: z.object({ id, amount }),
      annotations: changes,
    },
    (input) =>
      answerTool(async () => {
        const entry = await updateWaterEntry(userId, input.id, { amount: input.amount })
        return entry && JSON.stringify(entry)
      }, NOT_FOUND),
  )
  server.registerTool(
    'delete_water_entry',
    {
      title: 'Delete water',
      description: 'Deletes an entry for good.',
      inputSchema: z.object({ id }),
      annotations: changes,
    },
    (input) =>
      answerTool(
        async () => ((await removeWaterEntry(userId, input.id)) ? 'Deleted' : undefined),
        NOT_FOUND,
      ),
  )
}
