-- Dossier « Jeux de tir » à la place de Tuer Hier, avec Tuer Hier et Ricochet : l'accueil reste à 6 éléments. Le seed n'est pas
-- relancé en production, d'où cette migration. Un dossier ou une carte Ricochet déjà créés dans l'admin gardent leurs textes, et un
-- jeu déjà rangé ailleurs ne bouge pas. Base vide (installation neuve) : rien n'est créé ici, le seed s'en charge.
INSERT INTO `game_folders` (`id`, `slug`, `name`, `parent_id`, `sort_order`, `updated_at`)
SELECT lower(hex(randomblob(16))), 'jeux-de-tir', 'Jeux de tir', NULL, `sort_order`, CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM `games` WHERE `slug` = 'tuer-hier' AND `folder_id` IS NULL AND NOT EXISTS (SELECT 1 FROM `game_folders` WHERE `slug` = 'jeux-de-tir');--> statement-breakpoint
-- Annonce sans lien, complétée quand le jeu sera en ligne. Mêmes textes que src/content/games.ts.
INSERT INTO `games` (`id`, `slug`, `name`, `pitch`, `description`, `status`, `genre`, `accent_color`, `placeholder`, `published`, `sort_order`, `updated_at`)
SELECT lower(hex(randomblob(16))), 'ricochet', 'Ricochet', 'Le jeu de tir de Pierre arrive bientôt.', '', 'en-cours', 'Jeu de tir', '#9be15d', 1, 1,
  (SELECT max(`sort_order`) + 1 FROM `games`), CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM `game_folders` WHERE `slug` = 'jeux-de-tir' AND NOT EXISTS (SELECT 1 FROM `games` WHERE `slug` = 'ricochet');--> statement-breakpoint
UPDATE `games` SET `folder_id` = (SELECT `id` FROM `game_folders` WHERE `slug` = 'jeux-de-tir') WHERE `slug` IN ('tuer-hier', 'ricochet') AND `folder_id` IS NULL;
