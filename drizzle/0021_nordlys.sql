-- NORDLYS (projet 7), le jeu d'Akan : sa carte rejoint l'accueil. Le seed n'est pas relancé en production, d'où cette migration, avec
-- les mêmes textes que src/content/games.ts (vérifié par nordlys-migration.test.ts). Rien n'est ajouté à une base vide (le seed s'en
-- charge) ni si un jeu `nordlys` existe déjà ; elle se place à la fin de la liste.
INSERT INTO `games` (`id`, `slug`, `name`, `pitch`, `description`, `status`, `genre`, `accent_color`, `external_url`, `placeholder`, `published`, `sort_order`, `updated_at`)
SELECT lower(hex(randomblob(16))), 'nordlys', 'NORDLYS', 'Seul la nuit sur une route enneigée sans fin, ou jusqu''à quatre dans une forêt immense. Balade ou course. Gratuit, pour Windows et Mac.', 'Seul la nuit sur une route enneigée sans fin, ou jusqu''à quatre dans une forêt immense. Balade ou course. Gratuit, pour Windows et Mac.', 'en-cours', 'Rallye de nuit', '#ff5a1c', 'https://axolot691.github.io/nordlys-jeu/', 0, 1, (SELECT max(`sort_order`) + 1 FROM `games`), CAST(strftime('%s', 'now') AS integer) * 1000
WHERE EXISTS (SELECT 1 FROM `games`) AND NOT EXISTS (SELECT 1 FROM `games` WHERE `slug` = 'nordlys');
