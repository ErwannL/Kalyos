CREATE TABLE `press_games` (
	`game_id` text PRIMARY KEY NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `press_kit_media` (
	`media_id` text PRIMARY KEY NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `press_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`studio_text` text DEFAULT '' NOT NULL,
	`contact` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL
);
