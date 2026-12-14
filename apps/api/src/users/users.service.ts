import { Injectable, UnauthorizedException } from '@nestjs/common'
import type { Profile } from '@open-calorie-tracker/shared'
import { eq } from 'drizzle-orm'
import { Database } from '../db/database.js'
import { users } from '../db/schema.js'

export const normalizeUsername = (username: string) => username.toLowerCase()

@Injectable()
export class UsersService {
  constructor(private readonly database: Database) {}

  async profileOf(id: number): Promise<Profile> {
    const user = await this.database.db.query.users.findFirst({
      columns: { username: true },
      where: eq(users.id, id),
    })
    if (user === undefined) throw new UnauthorizedException()
    return user
  }

  async hasAny(): Promise<boolean> {
    return (await this.database.db.query.users.findFirst({ columns: { id: true } })) !== undefined
  }
}
