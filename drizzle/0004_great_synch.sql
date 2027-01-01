CREATE TABLE `achievements` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `achievements_game_key_unique` ON `achievements` (`game_id`,`key`);--> statement-breakpoint
CREATE TABLE `cloud_saves` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`game_id` text NOT NULL,
	`slot` integer NOT NULL,
	`data` text NOT NULL,
	`version` integer NOT NULL,
	`checksum` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cloud_saves_slot_unique` ON `cloud_saves` (`player_id`,`game_id`,`slot`);--> statement-breakpoint
CREATE TABLE `leaderboard_scores` (
	`id` text PRIMARY KEY NOT NULL,
	`leaderboard_id` text NOT NULL,
	`player_id` text NOT NULL,
	`score` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`leaderboard_id`) REFERENCES `leaderboards`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leaderboard_scores_unique` ON `leaderboard_scores` (`leaderboard_id`,`player_id`);--> statement-breakpoint
CREATE INDEX `leaderboard_scores_rank_idx` ON `leaderboard_scores` (`leaderboard_id`,`score`);--> statement-breakpoint
CREATE TABLE `leaderboards` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`order` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `leaderboards_game_key_unique` ON `leaderboards` (`game_id`,`key`);--> statement-breakpoint
CREATE TABLE `player_achievements` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`achievement_id` text NOT NULL,
	`unlocked_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`achievement_id`) REFERENCES `achievements`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_achievements_unique` ON `player_achievements` (`player_id`,`achievement_id`);