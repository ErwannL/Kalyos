PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_crash_reports` (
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
	`storage_key` text,
	`archive_size` integer NOT NULL,
	FOREIGN KEY (`group_id`) REFERENCES `crash_groups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_crash_reports`("id", "group_id", "game_id", "app_version", "platform", "engine_version", "build_version", "error_message", "crash_guid", "received_at", "storage_key", "archive_size") SELECT "id", "group_id", "game_id", "app_version", "platform", "engine_version", "build_version", "error_message", "crash_guid", "received_at", "storage_key", "archive_size" FROM `crash_reports`;--> statement-breakpoint
DROP TABLE `crash_reports`;--> statement-breakpoint
ALTER TABLE `__new_crash_reports` RENAME TO `crash_reports`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `crash_reports_game_guid_unique` ON `crash_reports` (`game_id`,`crash_guid`);--> statement-breakpoint
CREATE INDEX `crash_reports_group_idx` ON `crash_reports` (`group_id`,`received_at`);--> statement-breakpoint
CREATE INDEX `crash_reports_game_version_idx` ON `crash_reports` (`game_id`,`app_version`);