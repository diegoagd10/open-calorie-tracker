CREATE TABLE `daily_goal` (
	`user_id` text NOT NULL,
	`measure` text NOT NULL,
	`start_date` text NOT NULL,
	`type` text NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`user_id`, `measure`, `start_date`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`measure`) REFERENCES `goal_measure`(`name`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`type`) REFERENCES `goal_type`(`name`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `goal_measure` (
	`name` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `goal_type` (
	`name` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `recipe` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text COLLATE NOCASE NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recipe_user_id_name_uidx` ON `recipe` (`user_id`,`name`);--> statement-breakpoint
CREATE TABLE `recipe_ingredient` (
	`recipe_id` text NOT NULL,
	`position` integer NOT NULL,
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
	PRIMARY KEY(`recipe_id`, `position`),
	FOREIGN KEY (`recipe_id`) REFERENCES `recipe`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `weigh_in` (
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`weight` integer NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `weight_goal` (
	`user_id` text PRIMARY KEY NOT NULL,
	`goal_weight` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
