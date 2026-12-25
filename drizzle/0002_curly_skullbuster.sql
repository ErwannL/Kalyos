CREATE TABLE `releases` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`github_release_id` integer NOT NULL,
	`tag` text NOT NULL,
	`name` text NOT NULL,
	`body_markdown` text DEFAULT '' NOT NULL,
	`html_url` text NOT NULL,
	`published_at` integer NOT NULL,
	`prerelease` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `releases_github_release_id_unique` ON `releases` (`github_release_id`);--> statement-breakpoint
CREATE INDEX `releases_game_published_idx` ON `releases` (`game_id`,`published_at`);--> statement-breakpoint
ALTER TABLE `games` ADD `github_repo` text;