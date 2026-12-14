import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const issuerUser = sqliteTable('issuer_user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: integer({ mode: 'boolean' }).notNull(),
  image: text(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
})

export const issuerSession = sqliteTable(
  'issuer_session',
  {
    id: text().primaryKey(),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    token: text().notNull().unique(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => issuerUser.id, { onDelete: 'cascade' }),
  },
  (t) => [index('issuer_session_userId_idx').on(t.userId)],
)

export const issuerAccount = sqliteTable(
  'issuer_account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => issuerUser.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    scope: text(),
    password: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('issuer_account_userId_idx').on(t.userId)],
)

export const issuerVerification = sqliteTable(
  'issuer_verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('issuer_verification_identifier_idx').on(t.identifier)],
)

export const issuerOauthClient = sqliteTable(
  'issuer_oauth_client',
  {
    id: text().primaryKey(),
    clientId: text().notNull().unique(),
    clientSecret: text(),
    clientDiscoveryId: text(),
    disabled: integer({ mode: 'boolean' }),
    skipConsent: integer({ mode: 'boolean' }),
    enableEndSession: integer({ mode: 'boolean' }),
    subjectType: text(),
    scopes: text(),
    clientCredentialsScopes: text(),
    userId: text().references(() => issuerUser.id, { onDelete: 'cascade' }),
    createdAt: integer({ mode: 'timestamp_ms' }),
    updatedAt: integer({ mode: 'timestamp_ms' }),
    name: text(),
    uri: text(),
    icon: text(),
    contacts: text(),
    tos: text(),
    policy: text(),
    softwareId: text(),
    softwareVersion: text(),
    softwareStatement: text(),
    redirectUris: text().notNull(),
    postLogoutRedirectUris: text(),
    backchannelLogoutUri: text(),
    backchannelLogoutSessionRequired: integer({ mode: 'boolean' }),
    tokenEndpointAuthMethod: text(),
    applicationType: text(),
    jwks: text(),
    jwksUri: text(),
    grantTypes: text(),
    responseTypes: text(),
    requirePKCE: integer({ mode: 'boolean' }),
    dpopBoundAccessTokens: integer({ mode: 'boolean' }),
    referenceId: text(),
    metadata: text(),
  },
  (t) => [index('issuer_oauth_client_userId_idx').on(t.userId)],
)

export const issuerOauthResource = sqliteTable('issuer_oauth_resource', {
  id: text().primaryKey(),
  identifier: text().notNull().unique(),
  name: text().notNull(),
  accessTokenTtl: integer(),
  refreshTokenTtl: integer(),
  signingAlgorithm: text(),
  signingKeyId: text(),
  allowedScopes: text(),
  customClaims: text(),
  dpopBoundAccessTokensRequired: integer({ mode: 'boolean' }),
  disabled: integer({ mode: 'boolean' }),
  createdAt: integer({ mode: 'timestamp_ms' }),
  updatedAt: integer({ mode: 'timestamp_ms' }),
  policyVersion: integer(),
  metadata: text(),
})

export const issuerOauthClientResource = sqliteTable(
  'issuer_oauth_client_resource',
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => issuerOauthClient.clientId, { onDelete: 'cascade' }),
    resourceId: text()
      .notNull()
      .references(() => issuerOauthResource.identifier, { onDelete: 'cascade' }),
    metadata: text(),
    createdAt: integer({ mode: 'timestamp_ms' }),
  },
  (t) => [
    index('issuer_oauth_client_resource_clientId_idx').on(t.clientId),
    index('issuer_oauth_client_resource_resourceId_idx').on(t.resourceId),
    uniqueIndex('issuer_oauth_client_resource_clientId_resourceId_uidx').on(
      t.clientId,
      t.resourceId,
    ),
  ],
)

export const issuerOauthRefreshToken = sqliteTable(
  'issuer_oauth_refresh_token',
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text()
      .notNull()
      .references(() => issuerOauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text().references(() => issuerSession.id, { onDelete: 'set null' }),
    userId: text()
      .notNull()
      .references(() => issuerUser.id, { onDelete: 'cascade' }),
    referenceId: text(),
    authorizationCodeId: text(),
    resources: text(),
    requestedUserInfoClaims: text(),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    revoked: integer({ mode: 'timestamp_ms' }),
    rotatedAt: integer({ mode: 'timestamp_ms' }),
    rotationReplayResponse: text(),
    rotationReplayExpiresAt: integer({ mode: 'timestamp_ms' }),
    authTime: integer({ mode: 'timestamp_ms' }),
    confirmation: text(),
    scopes: text().notNull(),
  },
  (t) => [
    index('issuer_oauth_refresh_token_clientId_idx').on(t.clientId),
    index('issuer_oauth_refresh_token_sessionId_idx').on(t.sessionId),
    index('issuer_oauth_refresh_token_userId_idx').on(t.userId),
    index('issuer_oauth_refresh_token_authorizationCodeId_idx').on(t.authorizationCodeId),
  ],
)

export const issuerOauthAccessToken = sqliteTable(
  'issuer_oauth_access_token',
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text()
      .notNull()
      .references(() => issuerOauthClient.clientId, { onDelete: 'cascade' }),
    sessionId: text().references(() => issuerSession.id, { onDelete: 'set null' }),
    userId: text().references(() => issuerUser.id, { onDelete: 'cascade' }),
    referenceId: text(),
    authorizationCodeId: text(),
    resources: text(),
    requestedUserInfoClaims: text(),
    refreshId: text().references(() => issuerOauthRefreshToken.id, { onDelete: 'cascade' }),
    expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    revoked: integer({ mode: 'timestamp_ms' }),
    confirmation: text(),
    scopes: text().notNull(),
  },
  (t) => [
    index('issuer_oauth_access_token_clientId_idx').on(t.clientId),
    index('issuer_oauth_access_token_sessionId_idx').on(t.sessionId),
    index('issuer_oauth_access_token_userId_idx').on(t.userId),
    index('issuer_oauth_access_token_authorizationCodeId_idx').on(t.authorizationCodeId),
    index('issuer_oauth_access_token_refreshId_idx').on(t.refreshId),
  ],
)

export const issuerOauthConsent = sqliteTable(
  'issuer_oauth_consent',
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => issuerOauthClient.clientId, { onDelete: 'cascade' }),
    userId: text().references(() => issuerUser.id, { onDelete: 'cascade' }),
    referenceId: text(),
    resources: text(),
    requestedUserInfoClaims: text(),
    scopes: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [
    index('issuer_oauth_consent_clientId_idx').on(t.clientId),
    index('issuer_oauth_consent_userId_idx').on(t.userId),
  ],
)

export const issuerOauthClientAssertion = sqliteTable('issuer_oauth_client_assertion', {
  id: text().primaryKey(),
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
})

export const issuerSchema = {
  user: issuerUser,
  session: issuerSession,
  account: issuerAccount,
  verification: issuerVerification,
  oauthClient: issuerOauthClient,
  oauthResource: issuerOauthResource,
  oauthClientResource: issuerOauthClientResource,
  oauthRefreshToken: issuerOauthRefreshToken,
  oauthAccessToken: issuerOauthAccessToken,
  oauthConsent: issuerOauthConsent,
  oauthClientAssertion: issuerOauthClientAssertion,
}
