CREATE TABLE `likes` (
	`pattern_id` text NOT NULL,
	`voter_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`pattern_id`, `voter_hash`)
);
--> statement-breakpoint
CREATE TABLE `patterns` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`genre` text NOT NULL,
	`bpm` integer NOT NULL,
	`swing` integer NOT NULL,
	`bars` integer NOT NULL,
	`rows` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`likes` integer DEFAULT 0 NOT NULL,
	`reports` integer DEFAULT 0 NOT NULL,
	`hidden` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `patterns_new` ON `patterns` (`hidden`,`created_at`);--> statement-breakpoint
CREATE INDEX `patterns_genre_new` ON `patterns` (`hidden`,`genre`,`created_at`);--> statement-breakpoint
CREATE INDEX `patterns_popular` ON `patterns` (`hidden`,`likes`,`created_at`);--> statement-breakpoint
CREATE INDEX `patterns_user_time` ON `patterns` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `reports` (
	`pattern_id` text NOT NULL,
	`reporter_hash` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`pattern_id`, `reporter_hash`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`agreed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_name_key_unique` ON `users` (`name_key`);