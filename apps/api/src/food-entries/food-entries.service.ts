import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  type CreateFoodEntryInput,
  type EditableFoodEntry,
  ENTRY_DELETED_MESSAGE,
  type FoodEntryInput,
  type FoodLogEntry,
  NUTRIENTS,
  nutrientRecord,
  totalOf,
} from '@open-calorie-tracker/shared'
import { and, eq, getTableColumns, sql } from 'drizzle-orm'
import type { McpActor } from '../auth/policy/actors.js'
import { type Writer, writeAccess, writeBatch } from '../auth/policy/write.js'
import { Database } from '../db/database.js'
import { foodRequest, insertOnce, removeEntry } from '../db/insert-once.js'
import {
  type FoodEntry,
  type FoodSource,
  foodEntries,
  foodSources,
  servingSizes,
} from '../db/schema.js'
import { servingSizeBatch, ServingSizesService } from '../serving-sizes/serving-sizes.service.js'

export type StoredFood = FoodEntry & { servingSize: string; source: FoodSource }

export const toFoodLogEntry = (stored: StoredFood): FoodLogEntry => {
  const { id, name, quantity, servingSize, source, loggedAt, calories } = stored
  const perServing = { calories, ...nutrientRecord(({ key }) => stored[key]) }
  return {
    id,
    name,
    quantity,
    servingSize,
    source,
    type: 'food',
    loggedAt: loggedAt.toISOString(),
    calories: totalOf(calories, quantity),
    ...nutrientRecord(({ key }) => totalOf(perServing[key], quantity)),
    perServing,
  }
}

export const sourceIdOf = (source: FoodSource) =>
  sql<number>`(SELECT ${foodSources.id} FROM ${foodSources} WHERE ${foodSources.name} = ${source})`

const ownedBy = (userId: number, id: number) =>
  and(eq(foodEntries.id, id), eq(foodEntries.userId, userId))

type NamedFoodInput = Omit<FoodEntryInput, 'servingSizeId'> & { servingSize: string }
type AppendInput = Omit<CreateFoodEntryInput, 'servingSizeId'> & { servingSize: string }

@Injectable()
export class FoodEntriesService {
  constructor(
    private readonly database: Database,
    private readonly servingSizes: ServingSizesService,
  ) {}

  private async valuesOf(
    userId: number,
    { name, servingSizeId, quantity, calories, ...nutrients }: FoodEntryInput,
  ) {
    const servingSize = await this.servingSizes.find(userId, servingSizeId)
    if (servingSize === undefined) throw new BadRequestException(['Unknown serving size'])

    const values = {
      name,
      servingSizeId,
      quantity,
      calories,
      ...nutrientRecord(({ key }) => nutrients[key] ?? null),
    }
    return { values, servingSize: servingSize.name }
  }

  async find(userId: number, id: number): Promise<EditableFoodEntry> {
    const entry = await this.database.db
      .select({ entry: foodEntries, servingSize: servingSizes.name })
      .from(foodEntries)
      .innerJoin(servingSizes, eq(foodEntries.servingSizeId, servingSizes.id))
      .where(ownedBy(userId, id))
      .get()
    if (entry === undefined) throw new NotFoundException()

    const { quantity, loggedAt } = entry.entry
    return {
      id,
      loggedAt: loggedAt.toISOString(),
      name: entry.entry.name,
      servingSizeId: entry.entry.servingSizeId,
      servingSize: entry.servingSize,
      quantity,
      calories: entry.entry.calories,
      ...nutrientRecord(({ key }) => entry.entry[key]),
    }
  }

  async create(userId: number, input: CreateFoodEntryInput): Promise<FoodLogEntry> {
    const { values } = await this.valuesOf(userId, input)
    const { id } = await insertOnce(this.database.db, foodEntries, {
      ...values,
      userId,
      loggedAt: input.loggedAt === undefined ? new Date() : new Date(input.loggedAt),
      sourceId: sourceIdOf('manual'),
      requestId: input.requestId,
    })
    return this.foodLogEntry(userId, id)
  }

  async append(actor: McpActor, input: AppendInput): Promise<FoodLogEntry> {
    const { userId, grant } = writeAccess(actor, 'log_food')
    if (grant === undefined) {
      const { servingSize } = await this.servingSizes.findOrCreate(userId, {
        name: input.servingSize,
      })
      return this.create(userId, { ...input, servingSizeId: servingSize.id })
    }
    if (!input.requestId) throw new ForbiddenException()
    const { db } = this.database
    const { saved, notDeleted, missing } = foodRequest(userId, input.requestId)
    const writable = sql`${notDeleted} AND ${missing}`
    const { size, index, existing } = servingSizeBatch(db, userId, input.servingSize, writable)
    const nutrients = NUTRIENTS.map(({ key }) => sql`${input[key] ?? null}`)
    const loggedAt = input.loggedAt === undefined ? Date.now() : Date.parse(input.loggedAt)
    const insert = db
      .insert(foodEntries)
      .select(sql`
      SELECT NULL, ${userId}, ${loggedAt}, ${input.name},
        ${sourceIdOf('manual')}, (SELECT id FROM ${existing}), ${input.quantity}, ${input.calories},
        ${sql.join(nutrients, sql`, `)}, ${input.requestId}
      WHERE ${writable}`)
      .onConflictDoNothing({ target: [foodEntries.userId, foodEntries.requestId] })
    const [, , , [entry]] = await writeBatch(db, grant, [
      size,
      index,
      insert,
      this.storedFoods().where(and(notDeleted, saved)),
    ])
    if (entry === undefined) {
      if (actor.kind === 'oauth' && actor.permissions.includes('meals:read'))
        throw new ForbiddenException()
      throw new GoneException(ENTRY_DELETED_MESSAGE)
    }
    return toFoodLogEntry(entry)
  }

  private storedFoods() {
    return this.database.db
      .select({
        ...getTableColumns(foodEntries),
        servingSize: servingSizes.name,
        source: foodSources.name,
      })
      .from(foodEntries)
      .innerJoin(servingSizes, eq(foodEntries.servingSizeId, servingSizes.id))
      .innerJoin(foodSources, eq(foodEntries.sourceId, foodSources.id))
  }

  private async foodLogEntry(userId: number, id: number): Promise<FoodLogEntry> {
    const entry = await this.storedFoods().where(ownedBy(userId, id)).get()
    if (entry === undefined) throw new NotFoundException()
    return toFoodLogEntry(entry)
  }

  async update(userId: number, id: number, input: FoodEntryInput): Promise<FoodLogEntry> {
    const { values, servingSize } = await this.valuesOf(userId, input)
    const entry = await this.database.db
      .update(foodEntries)
      .set(values)
      .where(ownedBy(userId, id))
      .returning()
      .get()
    if (entry === undefined) throw new NotFoundException()
    const source = await this.database.db
      .select({ name: foodSources.name })
      .from(foodSources)
      .where(eq(foodSources.id, entry.sourceId))
      .get()
    return toFoodLogEntry({ ...entry, servingSize, source: source?.name ?? 'manual' })
  }

  async replace(actor: McpActor, id: number, input: NamedFoodInput): Promise<FoodLogEntry> {
    const { userId, grant } = writeAccess(actor, 'update_food_entry')
    const { db } = this.database
    const owned = ownedBy(userId, id)
    const exists = sql`EXISTS (SELECT 1 FROM ${foodEntries} WHERE ${owned})`
    const { size, index, existing } = servingSizeBatch(db, userId, input.servingSize, exists)
    const [, , , [entry]] = await writeBatch(db, grant, [
      size,
      index,
      db
        .update(foodEntries)
        .set({
          name: input.name,
          servingSizeId: sql`(SELECT id FROM ${existing})`,
          quantity: input.quantity,
          calories: input.calories,
          ...nutrientRecord(({ key }) => input[key] ?? null),
        })
        .where(owned),
      this.storedFoods().where(owned),
    ])
    if (entry === undefined) throw new NotFoundException()
    return toFoodLogEntry(entry)
  }

  async remove(actor: Writer, id: number): Promise<void> {
    const { userId, grant } = writeAccess(actor, 'delete_food_entry')
    await removeEntry(this.database.db, 'food', userId, id, grant)
  }
}
