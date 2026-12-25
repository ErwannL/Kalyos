CREATE TABLE `crash_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`signature` text NOT NULL,
	`title` text NOT NULL,
	`crash_type` text NOT NULL,
	`call_stack` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'nouveau' NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crash_groups_game_signature_unique` ON `crash_groups` (`game_id`,`signature`);--> statement-breakpoint
CREATE INDEX `crash_groups_last_seen_idx` ON `crash_groups` (`last_seen_at`);--> statement-breakpoint
CREATE TABLE `crash_ingest_keys` (
	`game_id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`rotated_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `crash_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`group_id` text NOT NULL,
	`game_id` text NOT NULL,
	`app_version` text NOT NULL,
	`platform` text NOT NULL,
	`engine_version` text NOT NULL,
	`build_version` text DEFAULT '' NOT NULL,
	`error_message` text DEFAULT '' NOT NULL,
	`crash_guid` text,
	`received_at` integer NOT NULL,
	`storage_key` text NOT NULL,
	`archive_size` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `crash_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crash_reports_game_guid_unique` ON `crash_reports` (`game_id`,`crash_guid`);--> statement-breakpoint
CREATE INDEX `crash_reports_group_idx` ON `crash_reports` (`group_id`,`received_at`);--> statement-breakpoint
CREATE INDEX `crash_reports_game_version_idx` ON `crash_reports` (`game_id`,`app_version`);--> statement-breakpoint
CREATE TABLE `telemetry_daily` (
	`game_id` text NOT NULL,
	`day` text NOT NULL,
	`version` text NOT NULL,
	`platform` text NOT NULL,
	`name` text NOT NULL,
	`count` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `telemetry_daily_unique` ON `telemetry_daily` (`game_id`,`day`,`version`,`platform`,`name`);