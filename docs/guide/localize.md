# Kalyos Localize

Localize sert à traduire les textes des jeux Unreal : on importe un fichier, on traduit (à la main ou avec l'IA), on réexporte le même fichier avec les traductions. Accessible à tous les membres ; la suppression d'un projet ou d'un fichier est réservée à l'owner.

> **Testé en réel une fois** : un appel minimal à l'API Claude (modèle `claude-haiku-5-5`, 18 tokens en entrée, 5 en sortie, réponse HTTP 200) a réussi le 9 déc. 2026 avec la configuration exacte du client Localize, après le correctif du commit `59baa79` (clé lue aussi dans `CLAUDE_API_KEY`, URL officielle forcée). La traduction complète d'un fichier n'a pas été rejouée en réel ; la démo et les tests utilisent un traducteur factice (il préfixe le texte par `[fr]`). L'import, l'édition et l'export marchent sans clé.

## 1. Créer un projet

`Localize` > **Nouveau projet** : **Nom du projet**, **Langue source (ex. en)**, **Langue cible (ex. fr)**, **Jeu lié (facultatif)**, **Description (facultatif)**, puis **Créer le projet**. Un projet correspond à une série ; sa mémoire (glossaire, personnages) lui est propre.

## 2. Importer un fichier

Sur la page du projet, **Importer un fichier** (`.csv` String Table ou `.po` du Localization Dashboard, 5 Mo maximum, UTF-8) puis **Importer**. « Fichier importé. »

- **CSV** : colonnes `Key,SourceString` ; les colonnes supplémentaires sont conservées. La cible est la colonne portant le code de la langue cible (par exemple `fr`) ; si elle n'existe pas, elle est ajoutée à la fin.
- **PO** : la clé est « Namespace,Key ». Les formes plurielles et l'en-tête du fichier ne sont pas traduits (ils restent tels quels).
- Une traduction déjà présente à l'import est marquée « relu ».

## 3. Relire, éditer, traduire

Cliquez sur le nom du fichier : la grille (**Filtrer les entrées** par **État** et **Recherche**) montre chaque entrée avec trois états : **à traduire**, **traduit par l'IA**, **relu**. Vous pouvez modifier la traduction, l'état et les notes d'une entrée, puis l'enregistrer.

Les **états** : une entrée « relue » n'est jamais écrasée par l'IA, et une entrée que vous modifiez pendant qu'une traduction est en cours est ignorée plutôt qu'écrasée (elle est signalée).

## 4. Glossaire et mémoire (`Glossaire, personnages, expressions`)

Chaque projet a une mémoire : **Glossaire** (terme, traduction, **Verrouillé**, rendus à proscrire), **Personnages** (nom, alias, genre, pronoms, registre tutoiement/vouvoiement, tics verbaux) et **Expressions récurrentes**. Elle est transmise à l'IA (seuls les termes présents dans les textes) puis **vérifiée** : un terme verrouillé mal traduit est corrigé automatiquement et signalé comme avertissement de cohérence. Cette mémoire est partagée avec l'outil manga via une copie figée du module `@manga/series-memory`.

## 5. Traduire avec l'IA

1. Cochez des entrées pour ne traduire que la sélection, ou ne cochez rien pour traduire toutes les entrées « à traduire » du fichier.
2. Cliquez sur **Traduire (IA)**. Un encadré **Confirmer la traduction IA** affiche le nombre d'entrées, une **estimation en tokens** (entrée et sortie) et ce que vous avez déjà consommé aujourd'hui.
3. **Confirmer la traduction** pour lancer, sinon rien n'est envoyé à l'IA.

Règles : 100 entrées au plus par clic (« Lot limité à 100 entrées : relancez pour la suite »), traitement par lots de 20. Les placeholders Unreal (`{0}`, `{Name}`, `<Tag>…</>`) doivent rester intacts : sinon l'entrée est refusée et listée (« Refusées (placeholders) »). Si le service d'IA est indisponible, un message l'indique et rien n'est modifié.

## 6. Exporter

**Exporter le fichier** télécharge le fichier d'origine dans lequel seules les traductions modifiées sont remplacées. Sans modification, le fichier exporté est identique octet pour octet à l'original. Attention : une cellule CSV qui commence par `=`, `+`, `-` ou `@` est reproduite telle quelle (pas de perte voulue) ; un tableur peut l'interpréter comme une formule.

## Coût et quota

- Modèle par défaut : `claude-haiku-5-5` (variable `LOCALIZE_MODEL`).
- **Quota journalier** par membre : 50 000 tokens (entrée + sortie), réglable par `LOCALIZE_DAILY_TOKEN_LIMIT`, calculé par jour UTC. Vérifié avant chaque traduction : si l'estimation dépasse ce qu'il reste, la traduction est refusée avec le message « Quota journalier d'IA dépassé… Réessayez demain (UTC) ou réduisez la sélection ». Le compteur est décompté après coup : deux traductions lancées en même temps peuvent dépasser la limite d'un lot.
- Le coût est **estimé** en interne sur un tarif indicatif de 1 dollar par million de tokens en entrée et 5 dollars par million en sortie. **Aucun écran n'affiche ce coût en euros ou en dollars** ; seuls les tokens apparaissent. La facture réelle est celle de la console Anthropic : créez-y une clé dédiée avec une limite de dépense.
- Clé : `ANTHROPIC_API_KEY` (repli : `CLAUDE_API_KEY`), jamais dans le code ni visible dans l'interface. Sans clé, seul **Traduire (IA)** est refusé.
- Vos textes sont envoyés à Anthropic au moment de la traduction.
