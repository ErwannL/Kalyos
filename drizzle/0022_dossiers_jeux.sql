CREATE TABLE `game_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`parent_id`) REFERENCES `game_folders`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_folders_slug_unique` ON `game_folders` (`slug`);--> statement-breakpoint
ALTER TABLE `games` ADD `folder_id` text REFERENCES `game_folders`(`id`) ON DELETE set null;--> statement-breakpoint
-- Premier dossier, à la place du premier de ses jeux. Seul le rangement change : les textes des cartes, modifiables dans l'admin,
-- restent intacts. Base vide (installation neuve) : rien n'est créé ici, le seed s'en charge.
INSERT INTO `game_folders` (`id`, `slug`, `name`, `parent_id`, `sort_order`, `updated_at`)
SELECT lower(hex(randomblob(16))), 'jeux-de-voitures', 'Jeux de voitures', NULL, min(`sort_order`), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM `games` WHERE `slug` IN ('ghostline', 'nordlys') HAVING count(*) > 0;--> statement-breakpoint
UPDATE `games` SET `folder_id` = (SELECT `id` FROM `game_folders` WHERE `slug` = 'jeux-de-voitures') WHERE `slug` IN ('ghostline', 'nordlys');
