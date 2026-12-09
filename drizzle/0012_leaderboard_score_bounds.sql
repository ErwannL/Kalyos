ALTER TABLE `leaderboards` ADD `min_score` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `leaderboards` ADD `max_score` integer DEFAULT 1000000000 NOT NULL;