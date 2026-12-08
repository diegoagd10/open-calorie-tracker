import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import {
  type CreateFoodEntryInput,
  type EditableFoodEntry,
  type FoodEntryInput,
  type FoodLogEntry,
  totalOf,
} from '@open-calorie-tracker/shared'
import { and, eq, getTableColumns, sql } from 'drizzle-orm'
import { Database } from '../db/database.js'
import { insertOnce } from '../db/insert-once.js'
import {
  type FoodEntry,
  type FoodSource,
  foodEntries,
  foodSources,
  servingSizes,
} from '../db/schema.js'
import { ServingSizesService } from '../serving-sizes/serving-sizes.service.js'

export type StoredFood = FoodEntry & { servingSize: string; source: FoodSource }

export const toFoodLogEntry = ({
  userId: _userId,
  servingSizeId: _servingSizeId,
  sourceId: _sourceId,
  requestId: _requestId,
  loggedAt,
  calories,
  protein,
  carbohydrate,
  fat,
  fiber,
  sugar,
  sodium,
  ...entry
}: StoredFood): FoodLogEntry => {
  const times = (value: number | null) => totalOf(value, entry.quantity)
  return {
    ...entry,
    type: 'food',
    loggedAt: loggedAt.toISOString(),
    calories: totalOf(calories, entry.quantity),
    protein: times(protein),
    carbohydrate: times(carbohydrate),
    fat: times(fat),
    fiber: times(fiber),
    sugar: times(sugar),
    sodium: times(sodium),
    perServing: { calories, protein, carbohydrate, fat, fiber, sugar, sodium },
  }
}

export const sourceIdOf = (source: FoodSource) =>
  sql<number>`(SELECT ${foodSources.id} FROM ${foodSources} WHERE ${foodSources.name} = ${source})`

const ownedBy = (userId: number, id: number) =>
  and(eq(foodEntries.id, id), eq(foodEntries.userId, userId))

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
      protein: nutrients.protein ?? null,
      carbohydrate: nutrients.carbohydrate ?? null,
      fat: nutrients.fat ?? null,
      fiber: nutrients.fiber ?? null,
      sugar: nutrients.sugar ?? null,
      sodium: nutrients.sodium ?? null,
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
      protein: entry.entry.protein,
      carbohydrate: entry.entry.carbohydrate,
      fat: entry.entry.fat,
      fiber: entry.entry.fiber,
      sugar: entry.entry.sugar,
      sodium: entry.entry.sodium,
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

  private async foodLogEntry(userId: number, id: number): Promise<FoodLogEntry> {
    const entry = await this.database.db
      .select({
        ...getTableColumns(foodEntries),
        servingSize: servingSizes.name,
        source: foodSources.name,
      })
      .from(foodEntries)
      .innerJoin(servingSizes, eq(foodEntries.servingSizeId, servingSizes.id))
      .innerJoin(foodSources, eq(foodEntries.sourceId, foodSources.id))
      .where(ownedBy(userId, id))
      .get()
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

  async remove(userId: number, id: number): Promise<void> {
    const deleted = await this.database.db
      .delete(foodEntries)
      .where(ownedBy(userId, id))
      .returning({ id: foodEntries.id })
    if (deleted.length === 0) throw new NotFoundException()
  }
}
