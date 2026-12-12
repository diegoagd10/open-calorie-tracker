CREATE TABLE `deleted_requests` (
	`user_id` integer NOT NULL,
	`type` text NOT NULL,
	`request_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `type`, `request_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `deleted_requests_expiry` ON `deleted_requests` (`expires_at`);--> statement-breakpoint
CREATE TABLE `serving_size_keys` (
	`user_id` integer NOT NULL,
	`key` text NOT NULL,
	`serving_size_id` integer NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`serving_size_id`) REFERENCES `serving_sizes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `serving_size_keys_size` ON `serving_size_keys` (`serving_size_id`);
--> statement-breakpoint
CREATE TRIGGER prevent_deleted_food_retry BEFORE INSERT ON food_entries
WHEN NEW.request_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM deleted_requests
  WHERE user_id = NEW.user_id AND type = 'food' AND request_id = NEW.request_id
    AND expires_at > unixepoch('subsec') * 1000
)
BEGIN
  SELECT RAISE(IGNORE);
END;
--> statement-breakpoint
CREATE TRIGGER prevent_deleted_water_retry BEFORE INSERT ON water_entries
WHEN NEW.request_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM deleted_requests
  WHERE user_id = NEW.user_id AND type = 'water' AND request_id = NEW.request_id
    AND expires_at > unixepoch('subsec') * 1000
)
BEGIN
  SELECT RAISE(IGNORE);
END;
