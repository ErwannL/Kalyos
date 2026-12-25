ALTER TABLE `subscriptions` ADD `player_id` text REFERENCES players(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `subscriptions_player_idx` ON `subscriptions` (`player_id`);