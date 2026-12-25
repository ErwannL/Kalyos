CREATE TABLE `bug_reports` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text,
	`game_name` text NOT NULL,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`author` text NOT NULL,
	`source` text DEFAULT 'discord' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `bug_reports_created_idx` ON `bug_reports` (`created_at`);--> statement-breakpoint
ALTER TABLE `releases` ADD `announced_at` integer;--> statement-breakpoint
-- Releases déjà enregistrées avant le bot : considérées comme annoncées (pas de rafale à la première livraison).
UPDATE `releases` SET `announced_at` = `created_at` WHERE `announced_at` IS NULL;
