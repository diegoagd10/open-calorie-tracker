CREATE TABLE `container_shape` (
	`name` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `water_container` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text COLLATE NOCASE NOT NULL,
	`shape` text NOT NULL,
	`size` integer NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`shape`) REFERENCES `container_shape`(`name`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `water_container_user_id_name_uidx` ON `water_container` (`user_id`,`name`);--> statement-breakpoint
CREATE UNIQUE INDEX `water_container_user_id_position_uidx` ON `water_container` (`user_id`,`position`);--> statement-breakpoint
ALTER TABLE `water_entry` ADD `container_id` text REFERENCES water_container(id);--> statement-breakpoint
ALTER TABLE `water_entry` ADD `container_name` text;--> statement-breakpoint
ALTER TABLE `water_entry` ADD `container_shape` text REFERENCES container_shape(name);