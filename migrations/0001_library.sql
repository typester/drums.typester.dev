CREATE TABLE `library` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`data` text DEFAULT '' NOT NULL,
	`deleted` integer DEFAULT 0 NOT NULL,
	`changed_at` integer NOT NULL,
	`rev` integer NOT NULL,
	PRIMARY KEY(`user_id`, `id`)
);
--> statement-breakpoint
CREATE INDEX `library_user_rev` ON `library` (`user_id`,`rev`);