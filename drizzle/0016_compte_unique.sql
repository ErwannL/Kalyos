CREATE TABLE `player_links` (
	`player_id` text NOT NULL,
	`game_slug` text NOT NULL,
	`external_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `players`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `player_links_game_external_uq` ON `player_links` (`game_slug`,`external_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `player_links_player_game_uq` ON `player_links` (`player_id`,`game_slug`);--> statement-breakpoint
-- Reconstruction de players (email devient facultatif). Les colonnes nouvelles valent NULL pour les lignes recopiées :
-- aucun pseudo inventé, aucune adresse marquée vérifiée. Le migrateur libSQL désactive déjà les clés étrangères
-- (client.migrate), donc DROP TABLE ne déclenche aucune cascade sur sessions, jetons, sauvegardes ou abonnements.
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_players` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text,
	`username` text,
	`email_verified_at` integer,
	`display_name` text NOT NULL,
	`password_hash` text NOT NULL,
	`consent_version` text NOT NULL,
	`consent_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`deleted_at` integer
);
--> statement-breakpoint
INSERT INTO `__new_players`("id", "email", "username", "email_verified_at", "display_name", "password_hash", "consent_version", "consent_at", "created_at", "deleted_at") SELECT "id", "email", NULL, NULL, "display_name", "password_hash", "consent_version", "consent_at", "created_at", "deleted_at" FROM `players`;--> statement-breakpoint
DROP TABLE `players`;--> statement-breakpoint
ALTER TABLE `__new_players` RENAME TO `players`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `players_email_unique` ON `players` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `players_username_lower_uq` ON `players` (lower(`username`));