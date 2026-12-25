'use server'

import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { findContainers } from '../../_shared/_lib/containers'
import { database } from '../../_shared/_lib/database'
import { ownerId } from '../../_shared/_lib/owner-id'
import { waterContainer, waterEntry } from '../../_shared/_lib/schema'
import { NewContainer } from './new-container.model'

const Name = z.string().trim().min(1).max(20)
const Size = z.number().min(0.1).max(128).multipleOf(0.1)

export async function saveContainer(
  id: string,
  container: NewContainer,
): Promise<'saved' | 'name taken'> {
  const userId = await ownerId()
  const known = z.uuid().parse(id)
  const { name, shape, size } = NewContainer.parse(container)
  const values = { name: Name.parse(name), shape, size: Size.parse(size) }
  const db = await database()
  const [taken] = await db
    .select({ id: waterContainer.id })
    .from(waterContainer)
    .where(and(eq(waterContainer.userId, userId), eq(waterContainer.name, values.name)))
  if (taken && taken.id !== known) return 'name taken'
  const [last] = await db
    .select({ position: waterContainer.position })
    .from(waterContainer)
    .where(eq(waterContainer.userId, userId))
    .orderBy(desc(waterContainer.position))
    .limit(1)
  await db
    .insert(waterContainer)
    .values({ id: known, userId, position: (last?.position ?? -1) + 1, ...values })
    .onConflictDoUpdate({
      target: waterContainer.id,
      set: values,
      setWhere: eq(waterContainer.userId, userId),
    })
  return 'saved'
}

export async function orderContainers(ids: string[]): Promise<void> {
  const userId = await ownerId()
  const wanted = z.uuid().array().parse(ids)
  const own = (await findContainers(userId)).map(({ id }) => id)
  const order = [...new Set([...wanted.filter((id) => own.includes(id)), ...own])]
  const db = await database()
  const [first, ...rest] = [
    (index: number): number => -1 - index,
    (index: number): number => index,
  ].flatMap((place) =>
    order.map((id, index) =>
      db
        .update(waterContainer)
        .set({ position: place(index) })
        .where(and(eq(waterContainer.userId, userId), eq(waterContainer.id, id))),
    ),
  )
  if (first) await db.batch([first, ...rest])
}

export async function deleteContainer(id: string): Promise<void> {
  const userId = await ownerId()
  const known = z.uuid().parse(id)
  const db = await database()
  await db.batch([
    db
      .update(waterEntry)
      .set({ containerId: null })
      .where(and(eq(waterEntry.userId, userId), eq(waterEntry.containerId, known))),
    db
      .delete(waterContainer)
      .where(and(eq(waterContainer.userId, userId), eq(waterContainer.id, known))),
  ])
}
