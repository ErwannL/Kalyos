-- Chapitre 3 (onboarding). Numéro 0019 et « when » fixe convenus entre les branches (0017 agent-user, 0018 ch2, 0020 agent-admin).
CREATE TABLE `onboarding_progress` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text,
	`user_id` text,
	`tour` text NOT NULL,
	`status` text NOT NULL,
	`step_id` text DEFAULT '' NOT NULL,
	`step_index` integer DEFAULT 0 NOT NULL,
	`step_count` integer DEFAULT 0 NOT NULL,
	`device` text,
	`started_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `onboarding_progress_subject_uq` ON `onboarding_progress` (coalesce(`player_id`, ''), coalesce(`user_id`, ''), `tour`);--> statement-breakpoint
CREATE INDEX `onboarding_progress_tour_idx` ON `onboarding_progress` (`tour`,`status`);--> statement-breakpoint
CREATE TABLE `onboarding_seen` (
	`id` text PRIMARY KEY NOT NULL,
	`player_id` text,
	`user_id` text,
	`snapshot` text NOT NULL,
	`session_key` text,
	`seen_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `onboarding_seen_subject_uq` ON `onboarding_seen` (coalesce(`player_id`, ''), coalesce(`user_id`, ''));