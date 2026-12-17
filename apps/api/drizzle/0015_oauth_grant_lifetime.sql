PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_oauth_connections` (
	`owner_id` integer NOT NULL,
	`client_id` text NOT NULL,
	`grant_id` text NOT NULL,
	`scopes` text NOT NULL,
	`approved_at` integer NOT NULL,
	`expires_at` integer,
	`sub` text,
	`revision` integer NOT NULL,
	`revoked_at` integer,
	PRIMARY KEY(`owner_id`, `client_id`),
	FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `oauth_client_versions`(`client_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_oauth_connections`("owner_id", "client_id", "grant_id", "scopes", "approved_at", "expires_at", "sub", "revision", "revoked_at") SELECT "owner_id", "client_id", "grant_id", "scopes", "approved_at", "expires_at", "sub", "revision", "revoked_at" FROM `oauth_connections`;--> statement-breakpoint
DROP TABLE `oauth_connections`;--> statement-breakpoint
ALTER TABLE `__new_oauth_connections` RENAME TO `oauth_connections`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_connections_grant_id_unique` ON `oauth_connections` (`grant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `oauth_connections_sub_unique` ON `oauth_connections` (`sub`);--> statement-breakpoint
CREATE INDEX `oauth_connections_expiry` ON `oauth_connections` (`expires_at`) WHERE "oauth_connections"."revoked_at" IS NULL;--> statement-breakpoint
ALTER TABLE `oauth_pending` ADD `lifetime` text DEFAULT '30d' NOT NULL;