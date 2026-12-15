import { ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common'
import {
  API_KEY_NAME_TAKEN_ERROR,
  API_SCOPES,
  type ApiKey,
  type ApiKeyCreateInput,
  INVALID_API_KEY_MESSAGE,
  apiKeyExpiresAt,
  mcpOperationsSchema,
} from '@open-calorie-tracker/shared'
import { and, desc, eq, gt, isNotNull, isNull, or } from 'drizzle-orm'
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto'
import type { Database } from '../../db/database.js'
import { apiKeys } from '../../db/schema.js'
import { type ApiKeyActor, userIdSchema } from '../policy/actors.js'

export const API_KEY_PREFIX = 'oct_live_'
const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const KEY_RANDOM_LENGTH = 32

const generateKey = () =>
  API_KEY_PREFIX +
  Array.from(
    { length: KEY_RANDOM_LENGTH },
    () => KEY_ALPHABET[randomInt(KEY_ALPHABET.length)],
  ).join('')

const previewOf = (key: string) => {
  const random = key.slice(API_KEY_PREFIX.length)
  return `${API_KEY_PREFIX}${random.slice(0, 4)}…${random.slice(-4)}`
}

const hashOf = (key: string) => createHash('sha256').update(key).digest('hex')

const CIPHER = 'aes-256-gcm'
const IV_BYTES = 12
const TAG_BYTES = 16

type StoredApiKey = typeof apiKeys.$inferSelect

export class ApiKeysService {
  private readonly encryptionKey: Buffer

  constructor(
    private readonly database: Database,
    apiKeySecret: string,
  ) {
    this.encryptionKey = createHash('sha256').update(apiKeySecret).digest()
  }

  private encrypt(key: string): string {
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv(CIPHER, this.encryptionKey, iv)
    const ciphertext = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
  }

  private decrypt(stored: string): string {
    const data = Buffer.from(stored, 'base64')
    const decipher = createDecipheriv(CIPHER, this.encryptionKey, data.subarray(0, IV_BYTES))
    decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    return Buffer.concat([
      decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8')
  }

  private toApiKey(stored: StoredApiKey): ApiKey {
    return {
      id: stored.id,
      name: stored.name,
      key: this.decrypt(stored.encryptedKey),
      preview: stored.preview,
      ...(stored.mcpOperations === null
        ? {}
        : { operations: mcpOperationsSchema.parse(stored.mcpOperations.split(' ')) }),
      createdAt: stored.createdAt.toISOString(),
      lastUsedAt: stored.lastUsedAt?.toISOString() ?? null,
      expiresAt: stored.expiresAt?.toISOString() ?? null,
    }
  }

  async list(userId: number): Promise<ApiKey[]> {
    const stored = await this.database.db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.userId, userId))
      .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id))
    return stored.map((key) => this.toApiKey(key))
  }

  async create(
    userId: number,
    { name, expiresIn, operations }: ApiKeyCreateInput,
    createdAt = new Date(),
  ): Promise<ApiKey> {
    const key = generateKey()
    const created = await this.database.db
      .insert(apiKeys)
      .values({
        userId,
        name,
        encryptedKey: this.encrypt(key),
        keyHash: operations ? 'mcp:' + hashOf(key) : hashOf(key),
        preview: previewOf(key),
        mcpOperations: operations?.join(' ') ?? null,
        createdAt,
        expiresAt: apiKeyExpiresAt(expiresIn, createdAt),
      })
      .onConflictDoNothing()
      .returning()
      .get()
    if (created === undefined) throw new ConflictException(API_KEY_NAME_TAKEN_ERROR)
    return this.toApiKey(created)
  }

  async remove(userId: number, id: number): Promise<void> {
    const removed = await this.database.db
      .delete(apiKeys)
      .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId)))
      .returning({ id: apiKeys.id })
    if (removed.length === 0) throw new NotFoundException()
  }

  async registerUse(
    key: string,
    purpose: 'exchange' | 'mcp',
    now = new Date(),
  ): Promise<ApiKeyActor> {
    const hash = hashOf(key)
    const full = and(eq(apiKeys.keyHash, hash), isNull(apiKeys.mcpOperations))
    const limited = and(eq(apiKeys.keyHash, 'mcp:' + hash), isNotNull(apiKeys.mcpOperations))
    const [used] = await this.database.db
      .update(apiKeys)
      .set({ lastUsedAt: now })
      .where(
        and(
          purpose === 'exchange' ? full : or(full, limited),
          or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
        ),
      )
      .returning({ id: apiKeys.id, userId: apiKeys.userId, mcpOperations: apiKeys.mcpOperations })
    if (used === undefined) throw new UnauthorizedException(INVALID_API_KEY_MESSAGE)
    const userId = userIdSchema.parse(used.userId)
    if (used.mcpOperations === null) return { kind: 'api-key', userId, scopes: API_SCOPES }
    return {
      kind: 'api-key',
      userId,
      keyId: used.id,
      scopes: [],
      operations: mcpOperationsSchema.parse(used.mcpOperations.split(' ')),
    }
  }
}
