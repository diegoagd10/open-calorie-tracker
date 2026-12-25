import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { answerOnce } from '../../../_shared/_lib/answer-once'
import { answerTool } from '../../../_shared/_lib/answer-tool'
import { findContainers } from '../../../_shared/_lib/containers'
import type { OutsideAccess } from '../../../_shared/_lib/outside-access.model'
import {
  ADDS,
  CHANGES,
  DELETED,
  Deleted,
  READS,
  date,
  time,
  timeZone,
} from '../../../_shared/_lib/tool-inputs'
import { ToolRefusal } from '../../../_shared/_lib/tool-refusal'
import type { WaterContainer } from '../../../_shared/_lib/water-container.model'
import { WaterAmount, WaterEntry } from '../api/models'
import { dayRange } from '../day-range'
import { localMoment, momentOf } from '../moment'
import type { LocalWaterEntry } from '../local-water-entry.model'
import { totalWater } from '../water'
import {
  createWaterEntry,
  findWaterEntries,
  findWaterEntry,
  removeWaterEntry,
  updateWaterEntry,
} from '../water-entries'

const NOT_FOUND = 'This entry does not exist'
const ShownEntry = WaterEntry.omit({ loggedAt: true }).extend({
  date: z.string().describe('The day it counts in'),
  time: z.string(),
})

const amount = WaterAmount.describe('US fluid ounces. A glass is 8.')
const id = z.int().positive().describe('The id of an entry from get_water_log or log_water')
const container = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .describe('The name of the container they used, for example Bottle. Its size is the amount.')

const toLocal = ({ loggedAt, ...entry }: WaterEntry, zone: string): LocalWaterEntry => ({
  ...entry,
  ...localMoment(loggedAt, zone),
})

const containerNamed = async (userId: string, name: string): Promise<WaterContainer> => {
  const all = await findContainers(userId)
  const found = all.find((one) => one.name.toLowerCase() === name.toLowerCase())
  if (found) return found
  const names = all.map((one) => `${one.name} (${one.size} fl oz)`).join(', ')
  throw new ToolRefusal(
    names
      ? `They have no container called ${name}. They have: ${names}.`
      : 'They have no containers. Send the amount.',
  )
}

export const registerWaterTools = (server: McpServer, { userId, scopes }: OutsideAccess): void => {
  if (scopes.includes('water:read'))
    server.registerTool(
      'get_water_log',
      {
        title: 'See water',
        description:
          'Lists the water logged in one day, newest first, its total in fl oz, and the containers the user owns.',
        inputSchema: z.object({ date, timeZone }),
        outputSchema: z.object({
          entries: ShownEntry.array(),
          total: z.number(),
          containers: z.object({ name: z.string(), shape: z.string(), size: z.number() }).array(),
        }),
        annotations: { ...READS, readOnlyHint: true },
      },
      (day) =>
        answerTool(async () => {
          const entries = await findWaterEntries(userId, dayRange(day))
          return {
            entries: entries.map((entry) => toLocal(entry, day.timeZone)),
            total: totalWater(entries.map((entry) => entry.amount)),
            containers: (await findContainers(userId)).map(({ name, shape, size }) => ({
              name,
              shape,
              size,
            })),
          }
        }),
    )
  if (!scopes.includes('water:write')) return
  server.registerTool(
    'log_water',
    {
      title: 'Log water',
      description:
        'Logs one drink, from today or from any past day the user forgot. Send the container by its name, or the amount. The user already said it, so do not ask again.',
      inputSchema: z.object({
        timeZone,
        container: container.optional(),
        amount: amount.optional(),
        date: date
          .optional()
          .describe('The day they drank it, as YYYY-MM-DD. Leave it out for today.'),
        time: time.optional(),
        requestId: z
          .uuid()
          .describe('A new UUID for each drink. Repeat it only to retry the same call.'),
      }),
      outputSchema: ShownEntry,
      annotations: ADDS,
    },
    ({ requestId, container: name, amount: said, ...moment }) =>
      answerTool(async () => {
        const saved = await answerOnce(`${userId} ${requestId}`, async () => {
          const loggedAt = momentOf(moment)
          const used = name === undefined ? undefined : await containerNamed(userId, name)
          const drunk = said ?? used?.size
          if (drunk === undefined)
            throw new ToolRefusal('Send the amount or the name of a container.')
          const drink = { amount: drunk, ...(used && { containerId: used.id }) }
          return new Response(JSON.stringify(await createWaterEntry(userId, drink, loggedAt)))
        })
        const entry = WaterEntry.parse(await saved.json())
        const current = saved.headers.has('Idempotency-Replayed')
          ? await findWaterEntry(userId, entry.id)
          : entry
        return current && toLocal(current, moment.timeZone)
      }, NOT_FOUND),
  )
  server.registerTool(
    'update_water_entry',
    {
      title: 'Change water',
      description:
        'Changes the amount, the container, the time or the day of an entry. Send only what changes. A new container brings its size, unless you send an amount.',
      inputSchema: z.object({
        id,
        timeZone,
        container: container.optional(),
        amount: amount.optional(),
        date: date.optional().describe('The day it moves to, as YYYY-MM-DD'),
        time: time.optional(),
      }),
      outputSchema: ShownEntry,
      annotations: CHANGES,
    },
    ({ id: entryId, container: name, amount: said, ...moment }) =>
      answerTool(async () => {
        const before = await findWaterEntry(userId, entryId)
        if (!before) return undefined
        const used = name === undefined ? undefined : await containerNamed(userId, name)
        const next = said ?? used?.size
        const edit = {
          ...(next !== undefined && { amount: next }),
          ...(used && { containerId: used.id }),
          ...((moment.date ?? moment.time) !== undefined && {
            loggedAt: momentOf(moment, before.loggedAt).toISOString(),
          }),
        }
        if (!Object.keys(edit).length) throw new ToolRefusal('Send what changes.')
        const updated = await updateWaterEntry(userId, entryId, edit)
        return updated && toLocal(updated, moment.timeZone)
      }, NOT_FOUND),
  )
  server.registerTool(
    'delete_water_entry',
    {
      title: 'Delete water',
      description: 'Deletes an entry for good.',
      inputSchema: z.object({ id }),
      outputSchema: Deleted,
      annotations: CHANGES,
    },
    (input) =>
      answerTool(
        async () => ((await removeWaterEntry(userId, input.id)) ? DELETED : undefined),
        NOT_FOUND,
      ),
  )
}
