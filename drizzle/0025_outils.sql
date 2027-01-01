-- Dossier « Outils » à la place de Lumiraw, qui y entre (Valorys l'y rejoindra) : l'accueil reste à 6 éléments. Seul le rangement de la
-- carte change, ni ses textes ni son lien. Le seed n'est pas relancé en production, d'où cette migration. Un dossier déjà créé dans
-- l'admin est repris, et Lumiraw ne bouge pas s'il est déjà rangé. Base vide (installation neuve) : rien n'est créé, le seed s'en charge.
INSERT INTO `game_folders` (`id`, `slug`, `name`, `parent_id`, `sort_order`, `updated_at`)
SELECT lower(hex(randomblob(16))), 'outils', 'Outils', NULL, `sort_order`, CAST(unixepoch('subsec') * 1000 AS INTEGER)
FROM `games` WHERE `slug` = 'lumiraw' AND `folder_id` IS NULL AND NOT EXISTS (SELECT 1 FROM `game_folders` WHERE `slug` = 'outils');--> statement-breakpoint
UPDATE `games` SET `folder_id` = (SELECT `id` FROM `game_folders` WHERE `slug` = 'outils') WHERE `slug` = 'lumiraw' AND `folder_id` IS NULL;
