CREATE TABLE `issuer_account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `issuer_account_userId_idx` ON `issuer_account` (`userId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_access_token` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`clientId` text NOT NULL,
	`sessionId` text,
	`userId` text,
	`referenceId` text,
	`authorizationCodeId` text,
	`resources` text,
	`requestedUserInfoClaims` text,
	`refreshId` text,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`revoked` integer,
	`confirmation` text,
	`scopes` text NOT NULL,
	FOREIGN KEY (`clientId`) REFERENCES `issuer_oauth_client`(`clientId`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sessionId`) REFERENCES `issuer_session`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`refreshId`) REFERENCES `issuer_oauth_refresh_token`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_oauth_access_token_token_unique` ON `issuer_oauth_access_token` (`token`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_access_token_clientId_idx` ON `issuer_oauth_access_token` (`clientId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_access_token_sessionId_idx` ON `issuer_oauth_access_token` (`sessionId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_access_token_userId_idx` ON `issuer_oauth_access_token` (`userId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_access_token_authorizationCodeId_idx` ON `issuer_oauth_access_token` (`authorizationCodeId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_access_token_refreshId_idx` ON `issuer_oauth_access_token` (`refreshId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_client` (
	`id` text PRIMARY KEY NOT NULL,
	`clientId` text NOT NULL,
	`clientSecret` text,
	`clientDiscoveryId` text,
	`disabled` integer,
	`skipConsent` integer,
	`enableEndSession` integer,
	`subjectType` text,
	`scopes` text,
	`clientCredentialsScopes` text,
	`userId` text,
	`createdAt` integer,
	`updatedAt` integer,
	`name` text,
	`uri` text,
	`icon` text,
	`contacts` text,
	`tos` text,
	`policy` text,
	`softwareId` text,
	`softwareVersion` text,
	`softwareStatement` text,
	`redirectUris` text NOT NULL,
	`postLogoutRedirectUris` text,
	`backchannelLogoutUri` text,
	`backchannelLogoutSessionRequired` integer,
	`tokenEndpointAuthMethod` text,
	`applicationType` text,
	`jwks` text,
	`jwksUri` text,
	`grantTypes` text,
	`responseTypes` text,
	`requirePKCE` integer,
	`dpopBoundAccessTokens` integer,
	`referenceId` text,
	`metadata` text,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_oauth_client_clientId_unique` ON `issuer_oauth_client` (`clientId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_client_userId_idx` ON `issuer_oauth_client` (`userId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_client_assertion` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `issuer_oauth_client_resource` (
	`id` text PRIMARY KEY NOT NULL,
	`clientId` text NOT NULL,
	`resourceId` text NOT NULL,
	`metadata` text,
	`createdAt` integer,
	FOREIGN KEY (`clientId`) REFERENCES `issuer_oauth_client`(`clientId`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`resourceId`) REFERENCES `issuer_oauth_resource`(`identifier`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `issuer_oauth_client_resource_clientId_idx` ON `issuer_oauth_client_resource` (`clientId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_client_resource_resourceId_idx` ON `issuer_oauth_client_resource` (`resourceId`);--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_oauth_client_resource_clientId_resourceId_uidx` ON `issuer_oauth_client_resource` (`clientId`,`resourceId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_consent` (
	`id` text PRIMARY KEY NOT NULL,
	`clientId` text NOT NULL,
	`userId` text,
	`referenceId` text,
	`resources` text,
	`requestedUserInfoClaims` text,
	`scopes` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`clientId`) REFERENCES `issuer_oauth_client`(`clientId`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `issuer_oauth_consent_clientId_idx` ON `issuer_oauth_consent` (`clientId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_consent_userId_idx` ON `issuer_oauth_consent` (`userId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_refresh_token` (
	`id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`clientId` text NOT NULL,
	`sessionId` text,
	`userId` text NOT NULL,
	`referenceId` text,
	`authorizationCodeId` text,
	`resources` text,
	`requestedUserInfoClaims` text,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`revoked` integer,
	`rotatedAt` integer,
	`rotationReplayResponse` text,
	`rotationReplayExpiresAt` integer,
	`authTime` integer,
	`confirmation` text,
	`scopes` text NOT NULL,
	FOREIGN KEY (`clientId`) REFERENCES `issuer_oauth_client`(`clientId`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sessionId`) REFERENCES `issuer_session`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_oauth_refresh_token_token_unique` ON `issuer_oauth_refresh_token` (`token`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_refresh_token_clientId_idx` ON `issuer_oauth_refresh_token` (`clientId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_refresh_token_sessionId_idx` ON `issuer_oauth_refresh_token` (`sessionId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_refresh_token_userId_idx` ON `issuer_oauth_refresh_token` (`userId`);--> statement-breakpoint
CREATE INDEX `issuer_oauth_refresh_token_authorizationCodeId_idx` ON `issuer_oauth_refresh_token` (`authorizationCodeId`);--> statement-breakpoint
CREATE TABLE `issuer_oauth_resource` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`name` text NOT NULL,
	`accessTokenTtl` integer,
	`refreshTokenTtl` integer,
	`signingAlgorithm` text,
	`signingKeyId` text,
	`allowedScopes` text,
	`customClaims` text,
	`dpopBoundAccessTokensRequired` integer,
	`disabled` integer,
	`createdAt` integer,
	`updatedAt` integer,
	`policyVersion` integer,
	`metadata` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_oauth_resource_identifier_unique` ON `issuer_oauth_resource` (`identifier`);--> statement-breakpoint
CREATE TABLE `issuer_session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `issuer_user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_session_token_unique` ON `issuer_session` (`token`);--> statement-breakpoint
CREATE INDEX `issuer_session_userId_idx` ON `issuer_session` (`userId`);--> statement-breakpoint
CREATE TABLE `issuer_user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issuer_user_email_unique` ON `issuer_user` (`email`);--> statement-breakpoint
CREATE TABLE `issuer_verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `issuer_verification_identifier_idx` ON `issuer_verification` (`identifier`);