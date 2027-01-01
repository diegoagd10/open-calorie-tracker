PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__water_entry_seq` (
	`seq` integer
);--> statement-breakpoint
INSERT INTO `__water_entry_seq` (`seq`) SELECT `seq` FROM `sqlite_sequence` WHERE `name` = 'water_entry';--> statement-breakpoint
CREATE TABLE `__new_water_entry` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`logged_at` integer NOT NULL,
	`amount` integer NOT NULL,
	`container_id` text,
	`container_name` text,
	`container_shape` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`container_id`) REFERENCES `water_container`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`container_shape`) REFERENCES `container_shape`(`name`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_water_entry`("id", "user_id", "logged_at", "amount", "container_id", "container_name", "container_shape") SELECT "id", "user_id", "logged_at", round("amount"*10), "container_id", "container_name", "container_shape" FROM `water_entry`;--> statement-breakpoint
DROP TABLE `water_entry`;--> statement-breakpoint
ALTER TABLE `__new_water_entry` RENAME TO `water_entry`;--> statement-breakpoint
UPDATE `sqlite_sequence` SET `seq` = (SELECT `seq` FROM `__water_entry_seq`) WHERE `name` = 'water_entry' AND EXISTS (SELECT 1 FROM `__water_entry_seq` WHERE `seq` IS NOT NULL AND `seq` > `sqlite_sequence`.`seq`);--> statement-breakpoint
INSERT INTO `sqlite_sequence` (`name`, `seq`) SELECT 'water_entry', `seq` FROM `__water_entry_seq` WHERE `seq` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `sqlite_sequence` WHERE `name` = 'water_entry');--> statement-breakpoint
DROP TABLE `__water_entry_seq`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `water_entry_user_logged_at_idx` ON `water_entry` (`user_id`,`logged_at`);