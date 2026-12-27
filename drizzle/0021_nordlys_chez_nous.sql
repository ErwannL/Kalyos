-- NORDLYS a sa page chez nous (src/app/nordlys) : la carte créée dans l'admin y mène, au lieu de quitter Kalyos pour la page d'Akan.
-- Seul un lien resté tel quel est changé : un lien modifié dans l'admin n'est pas touché.
UPDATE `games` SET `external_url` = 'https://kalyos.unicorn-geological.ts.net/nordlys', `updated_at` = CAST(strftime('%s', 'now') AS integer) * 1000 WHERE `slug` = 'nordlys' AND rtrim(`external_url`, '/') = 'https://axolot691.github.io/nordlys-jeu';
