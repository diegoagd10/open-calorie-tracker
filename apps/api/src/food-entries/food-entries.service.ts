import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import {
  type CreateFoodEntryInput,
  type EditableFoodEntry,
  type FoodEntryInput,
  type FoodLogEntry,
  NUTRIENTS,
  nutrientRecord,
  totalOf,
} from '@open-calorie-tracker/shared'
import { and, eq, getTableColumns, sql } from 'drizzle-orm'
import type { OAuthActor } from '../auth/policy/actors.js'
import { allowsDelegatedTool, appendPermissions } from '../auth/policy/delegated.js'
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

type DelegatedFoodInput = Omit<CreateFoodEntryInput, 'servingSizeId' | 'requestId'> & {
  servingSize: string
  requestId: string
}

const currentGrant = (actor: OAuthActor) => sql`EXISTS (
  SELECT 1 FROM oauth_connections c JOIN users u ON u.id=c.owner_id
  WHERE c.owner_id=${actor.userId} AND c.client_id=${actor.clientId} AND c.grant_id=${actor.grantId}
    AND c.sub IS NOT NULL AND c.revoked_at IS NULL AND c.expires_at > unixepoch('subsec') * 1000
    AND instr(' ' || c.scopes || ' ', ' meals:read ') > 0
    AND instr(' ' || c.scopes || ' ', ' meals:append ') > 0
)`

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

  // oxlint-disable-next-line local/no-comments
  /**
   * A retry may carry a different serving size. Check the grant and the request inside the write
   * batch before touching either table. If a new key was written and the grant just expired,
   * the NOT NULL owner constraint also rolls back that serving size.
   */
  async append(actor: OAuthActor, input: DelegatedFoodInput): Promise<FoodLogEntry> {
    if (!allowsDelegatedTool(actor, appendPermissions)) throw new ForbiddenException()
    const { userId } = actor
    const { db } = this.database
    const { saved, notDeleted, missing } = foodRequest(userId, input.requestId)
    const readable = sql`${currentGrant(actor)} AND ${notDeleted}`
    const writable = sql`${readable} AND ${missing}`
    const { size, index, existing } = servingSizeBatch(db, userId, input.servingSize, writable)
    const nutrients = NUTRIENTS.map(({ key }) => sql`${input[key] ?? null}`)
    const loggedAt = input.loggedAt === undefined ? Date.now() : Date.parse(input.loggedAt)
    const insert = db
      .insert(foodEntries)
      .select(sql`
      SELECT NULL, CASE WHEN ${writable} THEN ${userId} END, ${loggedAt}, ${input.name},
        ${sourceIdOf('manual')}, (SELECT id FROM ${existing}), ${input.quantity}, ${input.calories},
        ${sql.join(nutrients, sql`, `)}, ${input.requestId}
      WHERE changes()=1 OR (${writable})`)
      .onConflictDoNothing({ target: [foodEntries.userId, foodEntries.requestId] })
    const [, , , [entry]] = await db.batch([
      size,
      index,
      insert,
      this.storedFoods().where(and(readable, saved)),
    ])
    if (entry === undefined) throw new ForbiddenException()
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

  async remove(userId: number, id: number): Promise<void> {
    await removeEntry(this.database.db, 'food', userId, id)
  }
}
