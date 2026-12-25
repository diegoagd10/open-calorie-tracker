'use server'

import { z } from 'zod'
import { ownerId } from './owner-id'
import { removeRecipe, saveRecipe } from './saved-recipes'

const Name = z.string().trim().min(1).max(120)

export async function saveMealAsRecipe(
  mealId: string,
  name: string,
): Promise<'saved' | 'no such meal'> {
  const saved = await saveRecipe(await ownerId(), z.uuid().parse(mealId), Name.parse(name))
  return saved ? 'saved' : 'no such meal'
}

export async function deleteRecipe(id: string): Promise<void> {
  await removeRecipe(await ownerId(), z.uuid().parse(id))
}
