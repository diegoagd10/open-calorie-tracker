CREATE TABLE `oauth_client_versions` (
	`client_id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oauth_connections` (
	`owner_id` integer NOT NULL,
	`client_id` text NOT NULL,
	`grant_id` text NOT NULL,
	`scopes` text NOT NULL,
	`approved_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`sub` text,
	`revision` integer NOT NULL,
	`revoked_at` integer,
	PRIMARY KEY(`owner_id`, `client_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `oauth_client_versions`(`client_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_connections_grant_id_unique` ON `oauth_connections` (`grant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_connections_sub_unique` ON `oauth_connections` (`sub`);--> statement-breakpoint
CREATE INDEX `oauth_connections_expiry` ON `oauth_connections` (`expires_at`) WHERE "oauth_connections"."revoked_at" IS NULL;--> statement-breakpoint
CREATE TABLE `oauth_intents` (
	`nonce_hash` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`client_version` integer NOT NULL,
	`signed_query` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	FOREIGN KEY (`client_id`) REFERENCES `oauth_client_versions`(`client_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `oauth_intents_expiry` ON `oauth_intents` (`expires_at`);--> statement-breakpoint
CREATE TABLE `oauth_pending` (
	`owner_id` integer NOT NULL,
	`client_id` text NOT NULL,
	`grant_id` text NOT NULL,
	`scopes` text NOT NULL,
	`approved_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`sub` text PRIMARY KEY NOT NULL,
	`expected_revision` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `oauth_client_versions`(`client_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_pending_grant_id_unique` ON `oauth_pending` (`grant_id`);--> statement-breakpoint
CREATE INDEX `oauth_pending_owner` ON `oauth_pending` (`owner_id`,`client_id`);--> statement-breakpoint
CREATE INDEX `oauth_pending_expiry` ON `oauth_pending` (`expires_at`);--> statement-breakpoint
CREATE TABLE `oauth_subjects` (
	`subject_hash` text PRIMARY KEY NOT NULL,
	`sub` text,
	`authorization_code_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_subjects_sub_unique` ON `oauth_subjects` (`sub`);--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_subjects_authorization_code_id_unique` ON `oauth_subjects` (`authorization_code_id`);