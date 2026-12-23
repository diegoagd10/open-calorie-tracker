CREATE TABLE `water_entry` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`logged_at` integer NOT NULL,
	`amount` real NOT NULL,
	`request_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `water_entry_user_logged_at_idx` ON `water_entry` (`user_id`,`logged_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `water_entry_user_request_unique` ON `water_entry` (`user_id`,`request_id`);