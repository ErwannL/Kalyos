# Presentation script (English, about 1 min 30)

English version of [script-presentation.md](script-presentation.md). Image source: the screenshots produced by `npm run demo` (`demo/demo.spec.ts`), in `demo/out/`, named `NN-<page>-<state>.png`, or the `video.webm` of the same run. `NN` follows the order of the walkthrough; the names below are those of the reference run. If the rendering machine has no WebGL, shots 1 and 2 are named `01-accueil-lite-webgl-indisponible.png` and `02-accueil-lite-apres-scroll.png`: say so on screen instead of presenting the light version as 3D.

The demo uses **no real service**: Ascendrya (fake server), GitHub (locally signed webhook), Claude (fake translator) and e-mails (in memory). The voice-over therefore says nothing beyond what the demo proves, and the relevant shots carry a "simulation" overlay. The admin interface in the captures is in French; the interface language can be switched to English per user, but the demo does not show it.

| Shot | Time | Shot / capture | Voice-over |
|---|---|---|---|
| 1 | 0:00 – 0:09 | `01-accueil-3d.png` | Kalyos is the studio's website. A three-dimensional home page that introduces the studio and its games. |
| 2 | 0:09 – 0:18 | `02-accueil-3d-apres-scroll.png`, then `03-accueil-mode-degrade-force.png` | Content appears as you scroll. And if the computer can't keep up, or the visitor prefers less motion, the site switches by itself to a light version, with no 3D. |
| 3 | 0:18 – 0:24 | `04-studio.png` | One page presents the studio, and every game has its own. |
| 4 | 0:24 – 0:36 | `05-jeu-ascendrya-changelog.png` (overlay: "simulated release") | When a version is released on GitHub, the changelog is published on the game's page, with an "Update available" banner. |
| 5 | 0:36 – 0:46 | `06-newsletter-formulaire-rempli.png`, then `07-newsletter-confirmation-envoyee.png` | For the newsletter, consent is explicit, and every sign-up is confirmed by e-mail. Players can also create a Kalyos account. |
| 6 | 0:46 – 0:52 | `08-compte-inscription-formulaire.png`, then `09-compte-joueur-tableau.png` | One account for all the studio's games. |
| 7 | 0:52 – 1:04 | `11-admin-accueil-apres-connexion.png`, `12-admin-jeux-liste.png`, `14-admin-jeux-apres-creation.png` | For the team, an admin with two roles: games, pages and media are created and published there. |
| 8 | 1:04 – 1:14 | `18-admin-ascendrya-preinscriptions.png` (overlay: "simulated data"), then `19-admin-crashs-par-version.png` | Ascendrya's pre-registrations can be read there, and incoming crash reports are sorted by version. E-mail addresses are only shown in clear to owners. |
| 9 | 1:14 – 1:22 | `21-admin-tableau-de-bord.png` | A dashboard brings together players, crashes, releases and pre-registrations. |
| 10 | 1:22 – 1:32 | `22-admin-localize-projet-importe.png`, then `23-admin-localize-confirmation-traduction.png` (overlay: "fake translator") | Kalyos Localize imports the texts of an Unreal game and offers an assisted translation, after an estimate you must confirm. |
| 11 | 1:32 – 1:38 | `25-admin-journal.png` | Every access to personal data is recorded in a log, reserved for owners. |

## Continuous voice-over (text to record)

Kalyos is the studio's website. A three-dimensional home page that introduces the studio and its games. Content appears as you scroll. And if the computer can't keep up, or the visitor prefers less motion, the site switches by itself to a light version, with no 3D. One page presents the studio, and every game has its own. When a version is released on GitHub, the changelog is published on the game's page, with an "Update available" banner. For the newsletter, consent is explicit, and every sign-up is confirmed by e-mail. One account for all the studio's games. For the team, an admin with two roles: games, pages and media are created and published there. Ascendrya's pre-registrations can be read there, and incoming crash reports are sorted by version. E-mail addresses are only shown in clear to owners. A dashboard brings together players, crashes, releases and pre-registrations. Kalyos Localize imports the texts of an Unreal game and offers an assisted translation, after an estimate you must confirm. Every access to personal data is recorded in a log, reserved for owners.

About 200 words, 1 min 20 to 1 min 30 at a relaxed pace.

## What the script deliberately leaves out

No "download the game" (no game can be downloaded from the site), no player or crash figures, no promise of a regular newsletter (only the confirmation e-mail exists), no Discord (no capture, never tested for real), no claim of high-quality machine translation (the demo did not call the AI).
