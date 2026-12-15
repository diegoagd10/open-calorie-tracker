import { Injectable } from '@nestjs/common'
import {
  type ServingSize,
  type ServingSizeInput,
  servingSizeKey,
} from '@open-calorie-tracker/shared'
import { and, asc, eq, sql } from 'drizzle-orm'
import { type Writer, writeAccess, writeBatch } from '../auth/policy/write.js'
import { Database } from '../db/database.js'
import { servingSizeKeys, servingSizes } from '../db/schema.js'

const columns = { id: servingSizes.id, name: servingSizes.name }

const catalog = (db: Database['db']) =>
  db
    .select(columns)
    .from(servingSizeKeys)
    .innerJoin(
      servingSizes,
      and(
        eq(servingSizes.userId, servingSizeKeys.userId),
        eq(servingSizes.id, servingSizeKeys.servingSizeId),
      ),
    )

// oxlint-disable-next-line local/no-comments
/**
 * Run both inserts together, in this order. Only the first insert can supply a new size ID.
 */
export const servingSizeBatch = (
  db: Database['db'],
  userId: number,
  name: string,
  allowed = sql`1`,
) => {
  const key = servingSizeKey(name)
  const existing = catalog(db).where(
    and(eq(servingSizeKeys.userId, userId), eq(servingSizeKeys.key, key)),
  )
  const size = db
    .insert(servingSizes)
    .select(sql`SELECT NULL, ${userId}, ${name} WHERE ${allowed} AND NOT EXISTS ${existing}`)
    .returning(columns)
  const index = db.insert(servingSizeKeys).select(sql`SELECT ${userId}, ${key}, last_insert_rowid()
      WHERE changes() = 1`)
  return { size, index, existing }
}

@Injectable()
export class ServingSizesService {
  constructor(private readonly database: Database) {}

  list(userId: number): Promise<ServingSize[]> {
    return catalog(this.database.db)
      .where(eq(servingSizeKeys.userId, userId))
      .orderBy(asc(servingSizeKeys.key))
  }

  async findOrCreate(
    actor: Writer,
    { name }: ServingSizeInput,
  ): Promise<{ servingSize: ServingSize; created: boolean }> {
    const { userId, grant } = writeAccess(actor, 'create_serving_size')
    const { db } = this.database
    const { size, index, existing } = servingSizeBatch(db, userId, name)
    const [inserted, , [servingSize]] = await writeBatch(db, grant, [size, index, existing])
    if (servingSize === undefined) throw new Error(`Serving size "${name}" is missing`)
    return { servingSize, created: inserted.length === 1 }
  }

  find(userId: number, id: number): Promise<ServingSize | undefined> {
    return this.database.db
      .select(columns)
      .from(servingSizes)
      .where(and(eq(servingSizes.id, id), eq(servingSizes.userId, userId)))
      .get()
  }
}
