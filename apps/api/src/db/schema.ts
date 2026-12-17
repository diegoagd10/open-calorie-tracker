import { nutrientRecord } from '@open-calorie-tracker/shared'
import { sql } from 'drizzle-orm'
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

const requestColumns = () => ({ requestId: text('request_id') })

const oncePerRequest = (
  tableName: string,
  table: { userId: AnySQLiteColumn; requestId: AnySQLiteColumn },
) => uniqueIndex(`${tableName}_user_request_unique`).on(table.userId, table.requestId)

const serialId = () => integer('id').primaryKey({ autoIncrement: true })
const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' })

export const users = sqliteTable('users', {
  id: serialId(),
  username: text('username').notNull().unique(),
  displayUsername: text('display_username'),
  name: text('name'),
  email: text('email').unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at'),
  updatedAt: timestamp('updated_at'),
})

export const webCutover = sqliteTable(
  'oct_cutover',
  {
    id: integer('id').primaryKey(),
    cutoff: integer('cutoff')
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [check('single_cutover', sql`${table.id}=1`)],
)

export type User = typeof users.$inferSelect

const webRecord = () => ({
  id: serialId(),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
})

const webOwner = () =>
  integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' })

export const webAccounts = sqliteTable(
  'ba_account',
  {
    ...webRecord(),
    userId: webOwner(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    password: text('password'),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
  },
  (table) => [
    uniqueIndex('ba_account_provider_account_unique').on(table.providerId, table.accountId),
    uniqueIndex('ba_account_user_provider_unique').on(table.userId, table.providerId),
  ],
)

export const webSessions = sqliteTable(
  'ba_session',
  {
    ...webRecord(),
    userId: webOwner(),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
  },
  (table) => [index('ba_session_user').on(table.userId)],
)

export const webVerifications = sqliteTable(
  'ba_verification',
  {
    ...webRecord(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => [index('ba_verification_identifier').on(table.identifier)],
)

export const servingSizes = sqliteTable(
  'serving_sizes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
  },
  (table) => [
    uniqueIndex('serving_sizes_user_name_unique').on(
      table.userId,
      sql`${table.name} COLLATE NOCASE`,
    ),
  ],
)

export type ServingSize = typeof servingSizes.$inferSelect

export const foodSources = sqliteTable('food_sources', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name', { enum: ['manual'] })
    .notNull()
    .unique(),
})

export type FoodSource = (typeof foodSources.$inferSelect)['name']

export const foodEntries = sqliteTable(
  'food_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    loggedAt: integer('logged_at', { mode: 'timestamp_ms' }).notNull(),
    name: text('name').notNull(),
    sourceId: integer('source_id')
      .notNull()
      .references(() => foodSources.id),
    servingSizeId: integer('serving_size_id')
      .notNull()
      .references(() => servingSizes.id),
    quantity: real('quantity').notNull(),
    calories: real('calories').notNull(),
    ...nutrientRecord(({ key }) => real(key)),
    ...requestColumns(),
  },
  (table) => [
    index('food_entries_user_logged_at').on(table.userId, table.loggedAt),
    oncePerRequest('food_entries', table),
  ],
)

export type FoodEntry = typeof foodEntries.$inferSelect

export const waterEntries = sqliteTable(
  'water_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    loggedAt: integer('logged_at', { mode: 'timestamp_ms' }).notNull(),
    amount: real('amount').notNull(),
    ...requestColumns(),
  },
  (table) => [
    index('water_entries_user_logged_at').on(table.userId, table.loggedAt),
    oncePerRequest('water_entries', table),
  ],
)

export type WaterEntry = typeof waterEntries.$inferSelect

export const dailyGoals = sqliteTable('daily_goals', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  calories: integer('calories').notNull(),
  ...nutrientRecord(({ key }) => integer(key).notNull()),
  water: integer('water').notNull(),
})

export const apiKeys = sqliteTable(
  'api_keys',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    encryptedKey: text('encrypted_key').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    preview: text('preview').notNull(),
    mcpOperations: text('mcp_operations'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
  },
  (table) => [
    uniqueIndex('api_keys_user_name_unique').on(table.userId, sql`${table.name} COLLATE NOCASE`),
    index('api_keys_user_created_at').on(table.userId, table.createdAt),
  ],
)

export const weightEntries = sqliteTable(
  'weight_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    weight: real('weight').notNull(),
  },
  (table) => [uniqueIndex('weight_entries_user_date_unique').on(table.userId, table.date)],
)

export const weightGoals = sqliteTable('weight_goals', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  startWeight: real('start_weight').notNull(),
  goalWeight: real('goal_weight').notNull(),
  startDate: text('start_date').notNull(),
})

export const servingSizeKeys = sqliteTable(
  'serving_size_keys',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    servingSizeId: integer('serving_size_id')
      .notNull()
      .references(() => servingSizes.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.key] }),
    index('serving_size_keys_size').on(table.servingSizeId),
  ],
)

export const deletedRequests = sqliteTable(
  'deleted_requests',
  {
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['food', 'water'] }).notNull(),
    requestId: text('request_id').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.type, table.requestId] }),
    index('deleted_requests_expiry').on(table.expiresAt),
  ],
)

export {
  issuerUser,
  issuerSession,
  issuerAccount,
  issuerVerification,
  issuerOauthClient,
  issuerOauthResource,
  issuerOauthClientResource,
  issuerOauthRefreshToken,
  issuerOauthAccessToken,
  issuerOauthConsent,
  issuerOauthClientAssertion,
} from '../auth/oauth/schema.js'

export const oauthClientVersions = sqliteTable('oauth_client_versions', {
  clientId: text('client_id').primaryKey(),
  version: integer('version').notNull().default(0),
})

const oauthClientId = () =>
  text('client_id')
    .notNull()
    .references(() => oauthClientVersions.clientId)

export const oauthIntents = sqliteTable(
  'oauth_intents',
  {
    nonceHash: text('nonce_hash').primaryKey(),
    clientId: oauthClientId(),
    clientVersion: integer('client_version').notNull(),
    signedQuery: text('signed_query').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    consumedAt: timestamp('consumed_at'),
  },
  (table) => [index('oauth_intents_expiry').on(table.expiresAt)],
)

export const oauthSubjects = sqliteTable('oauth_subjects', {
  subjectHash: text('subject_hash').primaryKey(),
  sub: text('sub').unique(),
  authorizationCodeId: text('authorization_code_id').unique(),
})

const oauthGrant = () => ({
  ownerId: integer('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  clientId: oauthClientId(),
  grantId: text('grant_id').notNull().unique(),
  scopes: text('scopes').notNull(),
  approvedAt: timestamp('approved_at').notNull(),
})

export const oauthPending = sqliteTable(
  'oauth_pending',
  {
    ...oauthGrant(),
    sub: text('sub').primaryKey(),
    expectedRevision: integer('expected_revision').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    lifetime: text('lifetime', { enum: ['30d', '90d', '1y', 'never'] })
      .notNull()
      .default('30d'),
  },
  (table) => [
    index('oauth_pending_owner').on(table.ownerId, table.clientId),
    index('oauth_pending_expiry').on(table.expiresAt),
  ],
)

export const oauthConnections = sqliteTable(
  'oauth_connections',
  {
    ...oauthGrant(),
    expiresAt: timestamp('expires_at'),
    sub: text('sub').unique(),
    revision: integer('revision').notNull(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => [
    primaryKey({ columns: [table.ownerId, table.clientId] }),
    index('oauth_connections_expiry')
      .on(table.expiresAt)
      .where(sql`${table.revokedAt} IS NULL`),
  ],
)
