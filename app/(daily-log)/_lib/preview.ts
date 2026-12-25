import { createHmac, timingSafeEqual } from 'node:crypto'
import { auth } from '../../_shared/_lib/auth'
import { ToolRefusal } from '../../_shared/_lib/tool-refusal'
import { stateOf } from './meal-changes'
import type { MealChange, PlannedChange } from './meal-changes.model'
import type { Preview, PreviewFacts, PreviewOwner } from './preview.model'

const LASTS_MS = 24 * 60 * 60 * 1000

const sign = async (
  { userId, clientId }: PreviewOwner,
  { id, expiresAt, mealIds, before, after }: PreviewFacts,
  change: MealChange,
): Promise<string> => {
  const { secret } = await (await auth()).$context
  return createHmac('sha256', secret)
    .update(
      JSON.stringify(['preview', userId, clientId, id, expiresAt, mealIds, before, after, change]),
    )
    .digest('base64url')
}

export const signPreview = async (
  owner: PreviewOwner,
  { change, before, after }: PlannedChange,
): Promise<Preview> => {
  const facts = {
    id: crypto.randomUUID(),
    expiresAt: new Date(Date.now() + LASTS_MS).toISOString(),
    mealIds: [...new Set([...before, ...after].map(({ id }) => id))],
    before: stateOf(before),
    after: stateOf(after),
  }
  return { ...facts, signature: await sign(owner, facts, change) }
}

export const checkPreview = async (
  owner: PreviewOwner,
  preview: Preview,
  change: MealChange,
): Promise<void> => {
  const expected = Buffer.from(await sign(owner, preview, change))
  const sent = Buffer.from(preview.signature)
  if (expected.length !== sent.length || !timingSafeEqual(expected, sent))
    throw new ToolRefusal('This is not what the user saw. Show a new preview and ask again.')
  if (new Date(preview.expiresAt).getTime() < Date.now())
    throw new ToolRefusal('This preview is more than a day old. Show a new one.')
}
