CREATE TABLE `subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`game_id` text,
	`consent_text_version` text NOT NULL,
	`consent_at` integer NOT NULL,
	`confirm_token_hash` text NOT NULL,
	`confirmed_at` integer,
	`unsubscribe_token_hash` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_email_game_uq` ON `subscriptions` (`email`, coalesce(`game_id`, ''));--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_confirm_hash_uq` ON `subscriptions` (`confirm_token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `subscriptions_unsub_hash_uq` ON `subscriptions` (`unsubscribe_token_hash`);--> statement-breakpoint
CREATE INDEX `subscriptions_game_idx` ON `subscriptions` (`game_id`);