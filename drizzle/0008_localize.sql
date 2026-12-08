CREATE TABLE `ai_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`cost_micro_usd` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_usage_user_day_uq` ON `ai_usage` (`user_id`,`day`);--> statement-breakpoint
CREATE TABLE `loc_characters` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`source_name` text NOT NULL,
	`names` text DEFAULT '{}' NOT NULL,
	`aliases` text DEFAULT '[]' NOT NULL,
	`gender` text,
	`pronouns` text,
	`register` text,
	`verbal_tics` text DEFAULT '[]' NOT NULL,
	`notes` text,
	FOREIGN KEY (`project_id`) REFERENCES `loc_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `loc_characters_project_idx` ON `loc_characters` (`project_id`);--> statement-breakpoint
CREATE TABLE `loc_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`file_id` text NOT NULL,
	`position` integer NOT NULL,
	`key` text NOT NULL,
	`context` text,
	`source` text NOT NULL,
	`target` text DEFAULT '' NOT NULL,
	`state` text DEFAULT 'à-traduire' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`file_id`) REFERENCES `loc_files`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loc_entries_file_pos_uq` ON `loc_entries` (`file_id`,`position`);--> statement-breakpoint
CREATE INDEX `loc_entries_state_idx` ON `loc_entries` (`file_id`,`state`);--> statement-breakpoint
CREATE TABLE `loc_expressions` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`source` text NOT NULL,
	`renderings` text DEFAULT '{}' NOT NULL,
	`examples` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `loc_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `loc_expressions_project_idx` ON `loc_expressions` (`project_id`);--> statement-breakpoint
CREATE TABLE `loc_files` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`format` text NOT NULL,
	`name` text NOT NULL,
	`target_lang` text NOT NULL,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text,
	FOREIGN KEY (`project_id`) REFERENCES `loc_projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `loc_files_project_idx` ON `loc_files` (`project_id`);--> statement-breakpoint
CREATE TABLE `loc_glossary` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`source_term` text NOT NULL,
	`term_key` text NOT NULL,
	`translations` text DEFAULT '{}' NOT NULL,
	`category` text DEFAULT 'other' NOT NULL,
	`locked` integer DEFAULT false NOT NULL,
	`avoid` text DEFAULT '{}' NOT NULL,
	`notes` text,
	FOREIGN KEY (`project_id`) REFERENCES `loc_projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loc_glossary_term_uq` ON `loc_glossary` (`project_id`,`term_key`);--> statement-breakpoint
CREATE TABLE `loc_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`source_lang` text,
	`target_lang` text DEFAULT 'fr' NOT NULL,
	`description` text,
	`game_id` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE set null
);
