CREATE TABLE `github_audits` (
	`id` text PRIMARY KEY NOT NULL,
	`repo` text NOT NULL,
	`repo_key` text NOT NULL,
	`verdict` text NOT NULL,
	`reasons` text DEFAULT '[]' NOT NULL,
	`report` text DEFAULT '' NOT NULL,
	`commit_sha` text,
	`trigger` text NOT NULL,
	`orqea_card_url` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `github_audits_repo_created_idx` ON `github_audits` (`repo_key`,`created_at`);--> statement-breakpoint
ALTER TABLE `games` ADD `github_link_public` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `github_username` text;--> statement-breakpoint
ALTER TABLE `users` ADD `github_verified_at` integer;--> statement-breakpoint
ALTER TABLE `users` ADD `github_public` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Audits en ajout seul : aucune modification du contenu, aucune suppression. Seule exception, la mise à NULL de
-- created_by par la clé étrangère (ON DELETE SET NULL) quand le compte staff est supprimé.
CREATE TRIGGER `github_audits_no_update` BEFORE UPDATE OF `id`, `repo`, `repo_key`, `verdict`, `reasons`, `report`, `commit_sha`, `trigger`, `orqea_card_url`, `created_at` ON `github_audits`
BEGIN
	SELECT RAISE(ABORT, 'github_audits est en ajout seul');
END;--> statement-breakpoint
CREATE TRIGGER `github_audits_created_by_null_only` BEFORE UPDATE OF `created_by` ON `github_audits` WHEN NEW.`created_by` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'github_audits est en ajout seul');
END;--> statement-breakpoint
CREATE TRIGGER `github_audits_no_delete` BEFORE DELETE ON `github_audits`
BEGIN
	SELECT RAISE(ABORT, 'github_audits est en ajout seul');
END;
