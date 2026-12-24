CREATE TABLE `meal` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text,
	`logged_at` integer NOT NULL,
	`is_new` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meal_id_user_id_uidx` ON `meal` (`id`,`user_id`);--> statement-breakpoint
CREATE INDEX `meal_user_id_logged_at_idx` ON `meal` (`user_id`,`logged_at`);--> statement-breakpoint
CREATE TABLE `meal_ingredient` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`meal_id` text NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`serving_size` text NOT NULL,
	`quantity` integer NOT NULL,
	`calories` integer NOT NULL,
	`protein` integer NOT NULL,
	`carbohydrate` integer NOT NULL,
	`fat` integer NOT NULL,
	`fiber` integer,
	`sugar` integer,
	`sodium` integer,
	FOREIGN KEY (`meal_id`,`user_id`) REFERENCES `meal`(`id`,`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meal_ingredient_meal_id_user_id_idx` ON `meal_ingredient` (`meal_id`,`user_id`);