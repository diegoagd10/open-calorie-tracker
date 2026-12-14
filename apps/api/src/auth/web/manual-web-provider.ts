import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common'
import {
  type ChangePasswordInput,
  INCORRECT_CURRENT_PASSWORD_MESSAGE,
  type LoginInput,
  type RegisterInput,
} from '@open-calorie-tracker/shared'
import { eq, sql } from 'drizzle-orm'
import { Database } from '../../db/database.js'
import { manualUsers as users } from '../../db/manual-users.js'
import { UsersService, normalizeUsername } from '../../users/users.service.js'
import { AccessTokens } from '../access-tokens.js'
import { hashPassword, verifyPassword } from '../password.js'
import { type WebActor, userIdSchema } from '../policy/actors.js'
import type { WebProvider, WebSession } from './web-provider.js'

const dummyHash = hashPassword('dummy-password-for-timing')
const userExists = () => new ConflictException('An account already exists')

@Injectable()
export class ManualWebProvider implements WebProvider {
  constructor(
    private readonly database: Database,
    private readonly accounts: UsersService,
    private readonly tokens: AccessTokens,
  ) {}

  async signUp({ username, password }: RegisterInput): Promise<WebSession> {
    if (await this.accounts.hasAny()) throw userExists()

    const passwordHash = await hashPassword(password)
    // oxlint-disable-next-line local/no-comments
    // Bare column names: SQLite rejects table-qualified ones in INSERT and RETURNING.
    const column = (name: string) => sql.identifier(name)
    const [created] = await this.database.db.all<{ id: number }>(sql`
      INSERT INTO ${users} (${column(users.username.name)}, ${column(users.passwordHash.name)})
      SELECT ${normalizeUsername(username)}, ${passwordHash}
      WHERE NOT EXISTS (SELECT 1 FROM ${users})
      RETURNING ${column(users.id.name)}
    `)
    if (created === undefined) throw userExists()
    return this.issue(created.id)
  }

  async signIn({ username, password }: LoginInput): Promise<WebSession | null> {
    const user = await this.database.db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.username, normalizeUsername(username)))
      .get()
    const hash = user?.passwordHash ?? (await dummyHash)
    if (!(await verifyPassword(password, hash)) || !user) return null
    return this.issue(user.id)
  }

  async resolve(credential: string): Promise<WebSession | null> {
    const actor = await this.tokens.verifyAccessToken(credential)
    if (actor?.kind !== 'web') return null
    const owner = await this.database.db.query.users.findFirst({
      columns: { id: true },
      where: eq(users.id, actor.userId),
    })
    return owner ? { actor, credential } : null
  }

  async changePassword(
    { actor }: WebSession,
    { currentPassword, newPassword }: ChangePasswordInput,
  ): Promise<void> {
    const owner = eq(users.id, actor.userId)
    const user = await this.database.db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(owner)
      .get()
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new ForbiddenException(INCORRECT_CURRENT_PASSWORD_MESSAGE)
    }
    const passwordHash = await hashPassword(newPassword)
    await this.database.db.update(users).set({ passwordHash }).where(owner)
  }

  end(): Promise<void> {
    return Promise.resolve()
  }

  private async issue(id: number): Promise<WebSession> {
    const actor: WebActor = { kind: 'web', userId: userIdSchema.parse(id) }
    return { actor, credential: await this.tokens.issueAccessToken(actor) }
  }
}
