import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const ROLES = ["owner", "editor"] as const;
export type Role = (typeof ROLES)[number];

/** Langues de l'interface (carte 273) : préférence des utilisateurs staff, langue des abonnements. Le français est la référence. */
export const LOCALES = ["fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const AUDIT_ACTIONS = ["view_clear", "export_csv", "delete_crash_group", "agent_player_lookup"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  // Langue de l'interface d'admin (préférence de l'utilisateur, modifiable depuis l'admin).
  locale: text("locale", { enum: LOCALES }).notNull().default("fr"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  // Chapitre 2 : profil GitHub du membre (saisi dans l'admin, existence vérifiée auprès de GitHub à l'enregistrement).
  githubUsername: text("github_username"),
  githubVerifiedAt: integer("github_verified_at", { mode: "timestamp_ms" }),
  // Accord du membre (« Afficher mon GitHub ») : coché uniquement par le membre lui-même, remis à faux si le profil change.
  githubPublic: integer("github_public", { mode: "boolean" }).notNull().default(false),
});

// id = SHA-256 (hex) du jeton ; le jeton lui-même n'est jamais stocké.
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// Rate limiting : une ligne par clé (« email:… » ou « ip:… »).
export const loginAttempts = sqliteTable("login_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull(),
});

export type User = typeof users.$inferSelect;

// « sorti » (chapitre 3) : jeu publié et jouable ; « en-cours » : en construction ; « en-projet » : prévu.
export const GAME_STATUSES = ["en-cours", "en-projet", "sorti"] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

// Fichiers téléversés : le contenu vit dans un MediaStorage (clé aléatoire), la base garde les métadonnées.
export const media = sqliteTable("media", {
  id: text("id").primaryKey(),
  storageKey: text("storage_key").notNull().unique(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  alt: text("alt").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  uploadedBy: text("uploaded_by").references(() => users.id, { onDelete: "set null" }),
});

export const games = sqliteTable(
  "games",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    pitch: text("pitch").notNull(),
    // Markdown (rendu sans HTML brut).
    description: text("description").notNull().default(""),
    status: text("status", { enum: GAME_STATUSES }).notNull(),
    genre: text("genre").notNull(),
    accentColor: text("accent_color").notNull(),
    externalUrl: text("external_url"),
    // Repo GitHub lié (`owner/name`), pour le changelog et le webhook de releases.
    githubRepo: text("github_repo"),
    // Chapitre 2 : « Afficher le lien public » (décoché par défaut). Le bouton « Voir sur GitHub » n'apparaît que si la case est
    // cochée ET que le dernier audit du repo est « accepte » (voir src/lib/github-audit).
    githubLinkPublic: integer("github_link_public", { mode: "boolean" }).notNull().default(false),
    coverMediaId: text("cover_media_id").references(() => media.id, { onDelete: "set null" }),
    // Jeu provisoire dont le contenu reste à définir.
    placeholder: integer("placeholder", { mode: "boolean" }).notNull().default(false),
    published: integer("published", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("games_published_order_idx").on(t.published, t.sortOrder)],
);

// Releases GitHub publiées d'un jeu (jamais les brouillons).
export const releases = sqliteTable(
  "releases",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    githubReleaseId: integer("github_release_id").notNull().unique(),
    tag: text("tag").notNull(),
    name: text("name").notNull(),
    bodyMarkdown: text("body_markdown").notNull().default(""),
    htmlUrl: text("html_url").notNull(),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }).notNull(),
    prerelease: integer("prerelease", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    // Date de l'annonce Discord (null = pas encore annoncée) : sert à l'idempotence.
    announcedAt: integer("announced_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("releases_game_published_idx").on(t.gameId, t.publishedAt)],
);

export const pages = sqliteTable("pages", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  // Markdown (rendu sans HTML brut).
  body: text("body").notNull().default(""),
  published: integer("published", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// Espace presse (carte 262) : réglages uniques (ligne « main ») + sélections ordonnées de médias et de jeux.
// Les médias du kit sont uniquement des médias existants de l'admin ; supprimer un média ou un jeu le retire de la sélection.
export const pressSettings = sqliteTable("press_settings", {
  id: text("id").primaryKey(),
  // Markdown ; vide = reprise du premier paragraphe de la page « studio ».
  studioText: text("studio_text").notNull().default(""),
  // Markdown ; vide = « À compléter » à l'affichage.
  contact: text("contact").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const pressKitMedia = sqliteTable("press_kit_media", {
  mediaId: text("media_id")
    .primaryKey()
    .references(() => media.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
});

// Aucune ligne = tous les jeux publiés sont présentés.
export const pressGames = sqliteTable("press_games", {
  gameId: text("game_id")
    .primaryKey()
    .references(() => games.id, { onDelete: "cascade" }),
  sortOrder: integer("sort_order").notNull().default(0),
});

export type PressSettings = typeof pressSettings.$inferSelect;

export type Game = typeof games.$inferSelect;
export type Release = typeof releases.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Media = typeof media.$inferSelect;

// ---------------------------------------------------------------------------
// Plateforme joueurs (carte 202) : comptes Kalyos des joueurs, séparés du staff (`users`).
// ---------------------------------------------------------------------------

export const players = sqliteTable(
  "players",
  {
    id: text("id").primaryKey(),
    // Normalisé (trim + minuscules) : l'unicité est donc insensible à la casse. Facultatif (compte unique) : un compte créé
    // depuis un jeu n'a pas d'e-mail. Unique si présent (SQLite autorise plusieurs NULL dans un index unique).
    email: text("email").unique(),
    // Pseudo de connexion (compte unique, même règle qu'Ascendrya) : casse conservée, unicité sans casse (index sur lower()).
    // NULL pour les comptes créés avant le compte unique.
    username: text("username"),
    // Jamais renseigné pour l'instant : aucune adresse n'est marquée vérifiée.
    emailVerifiedAt: integer("email_verified_at", { mode: "timestamp_ms" }),
    displayName: text("display_name").notNull(),
    // argon2id, ou ancien format scrypt d'Ascendrya (`scrypt$N$sel$clé`) réécrit en argon2id à la connexion suivante.
    passwordHash: text("password_hash").notNull(),
    // Version du texte de confidentialité acceptée, et date du consentement (RGPD). `jeu:<slug>` : consentement donné dans le jeu.
    consentVersion: text("consent_version").notNull(),
    consentAt: integer("consent_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (t) => [uniqueIndex("players_username_lower_uq").on(sql`lower(${t.username})`)],
);

// Compte unique : lien entre un joueur Kalyos et son compte dans un jeu du studio (identifiant propre au jeu).
export const playerLinks = sqliteTable(
  "player_links",
  {
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    // Slug du jeu (pas de clé étrangère : le jeu peut exister avant sa fiche dans Kalyos).
    gameSlug: text("game_slug").notNull(),
    externalId: text("external_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("player_links_game_external_uq").on(t.gameSlug, t.externalId),
    uniqueIndex("player_links_player_game_uq").on(t.playerId, t.gameSlug),
  ],
);
export type PlayerLink = typeof playerLinks.$inferSelect;

// Session web du joueur : id = SHA-256 (hex) du jeton du cookie `kalyos_player`.
export const playerSessions = sqliteTable(
  "player_sessions",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("player_sessions_player_idx").on(t.playerId)],
);

export const API_TOKEN_SCOPES = ["play"] as const;
export type ApiTokenScope = (typeof API_TOKEN_SCOPES)[number];

// Jeton d'API pour un jeu (Bearer) : seul le SHA-256 (hex) du jeton est stocké.
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    scope: text("scope", { enum: API_TOKEN_SCOPES }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("api_tokens_player_idx").on(t.playerId)],
);

export type Player = typeof players.$inferSelect;
export type ApiToken = typeof apiTokens.$inferSelect;

// ---------------------------------------------------------------------------
// Données de jeu (carte 202, partie 2) : sauvegardes cloud, succès, classements.
// ---------------------------------------------------------------------------

export const SAVE_SLOTS = 10;
export const MAX_SAVE_BYTES = 1024 * 1024;

// Une sauvegarde par (joueur, jeu, emplacement). `data` : JSON en texte (≤ 1 Mo), `version` : compteur de
// concurrence optimiste (0 = jamais écrite), `checksum` : SHA-256 hex de `data`.
export const cloudSaves = sqliteTable(
  "cloud_saves",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    slot: integer("slot").notNull(),
    data: text("data").notNull(),
    version: integer("version").notNull(),
    checksum: text("checksum").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("cloud_saves_slot_unique").on(t.playerId, t.gameId, t.slot)],
);

export const achievements = sqliteTable(
  "achievements",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    // Succès caché : nom et description ne sont révélés qu'une fois débloqué.
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("achievements_game_key_unique").on(t.gameId, t.key)],
);

export const playerAchievements = sqliteTable(
  "player_achievements",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    achievementId: text("achievement_id")
      .notNull()
      .references(() => achievements.id, { onDelete: "cascade" }),
    unlockedAt: integer("unlocked_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("player_achievements_unique").on(t.playerId, t.achievementId)],
);

export const LEADERBOARD_ORDERS = ["desc", "asc"] as const;
export type LeaderboardOrder = (typeof LEADERBOARD_ORDERS)[number];

/** Bornes par défaut d'un score : sûres (entier fini, 0 ≤ score ≤ 1e9), réglables par classement dans l'admin. */
export const DEFAULT_SCORE_MIN = 0;
export const DEFAULT_SCORE_MAX = 1_000_000_000;

export const leaderboards = sqliteTable(
  "leaderboards",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    // desc : le plus grand score gagne ; asc : le plus petit (chronos).
    order: text("order", { enum: LEADERBOARD_ORDERS }).notNull(),
    // Bornes incluses d'un score accepté (422 `score_out_of_range` en dehors).
    minScore: integer("min_score").notNull().default(DEFAULT_SCORE_MIN),
    maxScore: integer("max_score").notNull().default(DEFAULT_SCORE_MAX),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("leaderboards_game_key_unique").on(t.gameId, t.key)],
);

// Un seul score par joueur et par classement : le meilleur selon l'ordre du classement.
export const leaderboardScores = sqliteTable(
  "leaderboard_scores",
  {
    id: text("id").primaryKey(),
    leaderboardId: text("leaderboard_id")
      .notNull()
      .references(() => leaderboards.id, { onDelete: "cascade" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    score: integer("score").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("leaderboard_scores_unique").on(t.leaderboardId, t.playerId),
    index("leaderboard_scores_rank_idx").on(t.leaderboardId, t.score),
  ],
);

export type CloudSave = typeof cloudSaves.$inferSelect;
export type Achievement = typeof achievements.$inferSelect;
export type Leaderboard = typeof leaderboards.$inferSelect;

// ---------------------------------------------------------------------------
// Crash reports et télémétrie (carte 203).
// ---------------------------------------------------------------------------

// Clé d'ingestion d'un jeu (crash reports Unreal, télémétrie sans jeton joueur). Table dédiée plutôt qu'une colonne de
// `games` : ainsi le secret ne peut pas fuiter par une ligne `Game` passée à un composant (vitrine, formulaire admin).
export const crashIngestKeys = sqliteTable("crash_ingest_keys", {
  gameId: text("game_id")
    .primaryKey()
    .references(() => games.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  rotatedAt: integer("rotated_at", { mode: "timestamp_ms" }).notNull(),
});

export const CRASH_STATUSES = ["nouveau", "en-cours", "résolu", "ignoré"] as const;
export type CrashStatus = (typeof CRASH_STATUSES)[number];

// Groupe de crashs : même jeu, même signature (hash des 5 premières frames normalisées + type de crash).
export const crashGroups = sqliteTable(
  "crash_groups",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    signature: text("signature").notNull(),
    title: text("title").notNull(),
    crashType: text("crash_type").notNull(),
    // Pile du premier rapport du groupe (tronquée), pour l'affichage.
    callStack: text("call_stack").notNull().default(""),
    status: text("status", { enum: CRASH_STATUSES }).notNull().default("nouveau"),
    firstSeenAt: integer("first_seen_at", { mode: "timestamp_ms" }).notNull(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
    count: integer("count").notNull().default(1),
  },
  (t) => [
    uniqueIndex("crash_groups_game_signature_unique").on(t.gameId, t.signature),
    index("crash_groups_last_seen_idx").on(t.lastSeenAt),
  ],
);

// Rapport individuel. L'archive brute est dans un MediaStorage dédié (clé aléatoire, jamais servie publiquement).
export const crashReports = sqliteTable(
  "crash_reports",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .notNull()
      .references(() => crashGroups.id, { onDelete: "cascade" }),
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    appVersion: text("app_version").notNull(),
    platform: text("platform").notNull(),
    engineVersion: text("engine_version").notNull(),
    buildVersion: text("build_version").notNull().default(""),
    errorMessage: text("error_message").notNull().default(""),
    // CrashGUID du CrashContext : idempotence (renvoi du même rapport par le client). Nul si absent.
    crashGuid: text("crash_guid"),
    receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
    // Nul : archive non conservée (stockage Blob privé non configuré). Les métadonnées et le groupe restent enregistrés.
    storageKey: text("storage_key"),
    archiveSize: integer("archive_size").notNull(),
    // Vrai : le store privé est configuré mais l'écriture a échoué (archive non conservée, rapport enregistré quand même).
    archiveFailed: integer("archive_failed", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    // Unique par jeu (et non globalement) : la clé d'un jeu ne peut pas « réserver » un GUID chez un autre jeu.
    uniqueIndex("crash_reports_game_guid_unique").on(t.gameId, t.crashGuid),
    index("crash_reports_group_idx").on(t.groupId, t.receivedAt),
    index("crash_reports_game_version_idx").on(t.gameId, t.appVersion),
  ],
);

// Télémétrie agrégée : un compteur par jour (UTC) / jeu / version / plateforme / nom d'événement. Aucun identifiant.
export const telemetryDaily = sqliteTable(
  "telemetry_daily",
  {
    gameId: text("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    version: text("version").notNull(),
    platform: text("platform").notNull(),
    name: text("name").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [uniqueIndex("telemetry_daily_unique").on(t.gameId, t.day, t.version, t.platform, t.name)],
);

export type CrashGroup = typeof crashGroups.$inferSelect;
export type CrashReport = typeof crashReports.$inferSelect;

// ---------------------------------------------------------------------------
// Bot Discord (carte 205) : signalements de bug de repli (quand Orqea n'est pas joignable).
// ---------------------------------------------------------------------------

export const bugReports = sqliteTable(
  "bug_reports",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id").references(() => games.id, { onDelete: "set null" }),
    gameName: text("game_name").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    // Pseudo Discord uniquement (aucun e-mail, aucun identifiant).
    author: text("author").notNull(),
    source: text("source").notNull().default("discord"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("bug_reports_created_idx").on(t.createdAt)],
);
export type BugReport = typeof bugReports.$inferSelect;

// ---------------------------------------------------------------------------
// Newsletter et préinscriptions (carte 207). Aucune IP stockée : le rate limit passe par `login_attempts`.
// ---------------------------------------------------------------------------

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    // Adresse normalisée (trim + minuscules).
    email: text("email").notNull(),
    // null = newsletter du studio ; sinon préinscription à un jeu.
    gameId: text("game_id").references(() => games.id, { onDelete: "cascade" }),
    // Compte joueur propriétaire (abonnement créé depuis « Mon compte »), null = abonnement anonyme.
    // Seul ce lien rattache un abonnement à un compte : l'e-mail du compte n'est pas vérifié.
    playerId: text("player_id").references(() => players.id, { onDelete: "cascade" }),
    consentTextVersion: text("consent_text_version").notNull(),
    consentAt: integer("consent_at", { mode: "timestamp_ms" }).notNull(),
    // SHA-256 (hex) des jetons ; les jetons eux-mêmes ne sont jamais stockés.
    confirmTokenHash: text("confirm_token_hash").notNull(),
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    unsubscribeTokenHash: text("unsubscribe_token_hash").notNull(),
    // Origine du formulaire : « accueil » ou « jeu ».
    source: text("source").notNull(),
    // Langue de l'inscription : celle des e-mails transactionnels (défaut fr pour les lignes existantes).
    locale: text("locale", { enum: LOCALES }).notNull().default("fr"),
    // Sert aussi de base à l'expiration du jeton de confirmation (7 jours), remis à jour à chaque nouvel envoi.
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    // NULL étant distinct en SQLite, la newsletter (game_id null) est ramenée à '' pour l'unicité.
    uniqueIndex("subscriptions_email_game_uq").on(t.email, sql`coalesce(${t.gameId}, '')`),
    uniqueIndex("subscriptions_confirm_hash_uq").on(t.confirmTokenHash),
    uniqueIndex("subscriptions_unsub_hash_uq").on(t.unsubscribeTokenHash),
    index("subscriptions_game_idx").on(t.gameId),
    index("subscriptions_player_idx").on(t.playerId),
  ],
);
export type Subscription = typeof subscriptions.$inferSelect;

// ---------------------------------------------------------------------------
// Kalyos Localize (carte 206). Un projet = une « série » de la mémoire partagée avec l'outil manga.
// ---------------------------------------------------------------------------

export const LOC_FORMATS = ["csv", "po"] as const;
export type LocFormat = (typeof LOC_FORMATS)[number];
export const LOC_STATES = ["à-traduire", "traduit-ia", "relu"] as const;
export type LocState = (typeof LOC_STATES)[number];

export const locProjects = sqliteTable("loc_projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sourceLang: text("source_lang"),
  targetLang: text("target_lang").notNull().default("fr"),
  description: text("description"),
  gameId: text("game_id").references(() => games.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const locCharacters = sqliteTable(
  "loc_characters",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => locProjects.id, { onDelete: "cascade" }),
    sourceName: text("source_name").notNull(),
    // JSON : { langue: nom traduit }.
    names: text("names").notNull().default("{}"),
    aliases: text("aliases").notNull().default("[]"),
    gender: text("gender"),
    pronouns: text("pronouns"),
    register: text("register"),
    verbalTics: text("verbal_tics").notNull().default("[]"),
    notes: text("notes"),
  },
  (t) => [index("loc_characters_project_idx").on(t.projectId)],
);

export const locGlossary = sqliteTable(
  "loc_glossary",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => locProjects.id, { onDelete: "cascade" }),
    sourceTerm: text("source_term").notNull(),
    // Terme normalisé (trim + minuscules) : unicité par projet, insensible à la casse.
    termKey: text("term_key").notNull(),
    translations: text("translations").notNull().default("{}"),
    category: text("category").notNull().default("other"),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    avoid: text("avoid").notNull().default("{}"),
    notes: text("notes"),
  },
  (t) => [uniqueIndex("loc_glossary_term_uq").on(t.projectId, t.termKey)],
);

export const locExpressions = sqliteTable(
  "loc_expressions",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => locProjects.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    renderings: text("renderings").notNull().default("{}"),
    examples: text("examples").notNull().default("[]"),
  },
  (t) => [index("loc_expressions_project_idx").on(t.projectId)],
);

// Le contenu original est conservé tel quel (texte UTF-8, BOM et fins de ligne inclus) : l'export le réécrit
// en ne remplaçant que les cibles modifiées.
export const locFiles = sqliteTable(
  "loc_files",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => locProjects.id, { onDelete: "cascade" }),
    format: text("format", { enum: LOC_FORMATS }).notNull(),
    name: text("name").notNull(),
    targetLang: text("target_lang").notNull(),
    content: text("content").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [index("loc_files_project_idx").on(t.projectId)],
);

export const locEntries = sqliteTable(
  "loc_entries",
  {
    id: text("id").primaryKey(),
    fileId: text("file_id")
      .notNull()
      .references(() => locFiles.id, { onDelete: "cascade" }),
    // Rang de l'enregistrement dans le fichier d'origine (ligne CSV, entrée PO).
    position: integer("position").notNull(),
    // Clé Unreal : `Key` (CSV) ou `msgctxt` « Namespace,Key » (PO).
    key: text("key").notNull(),
    // Commentaires extraits du PO (`#.`), affichés au traducteur.
    context: text("context"),
    source: text("source").notNull(),
    target: text("target").notNull().default(""),
    state: text("state", { enum: LOC_STATES }).notNull().default("à-traduire"),
    notes: text("notes").notNull().default(""),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("loc_entries_file_pos_uq").on(t.fileId, t.position), index("loc_entries_state_idx").on(t.fileId, t.state)],
);

// Consommation de l'IA par membre du staff et par jour UTC (quota journalier).
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    // Coût estimé en micro-dollars.
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
  },
  (t) => [uniqueIndex("ai_usage_user_day_uq").on(t.userId, t.day)],
);
export type LocEntry = typeof locEntries.$inferSelect;

// Journal des consultations de données personnelles par le staff (RGPD). Ne contient jamais d'e-mail :
// seulement l'action, la cible, le nombre de lignes et des filtres courts (page, langue, jeu).
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    // Le compte staff peut être supprimé : l'entrée est conservée, sans auteur.
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action", { enum: AUDIT_ACTIONS }).notNull(),
    target: text("target").notNull(),
    rowCount: integer("row_count").notNull(),
    filters: text("filters").notNull().default("{}"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("audit_log_created_idx").on(t.createdAt)],
);
export type AuditEntry = typeof auditLog.$inferSelect;

// ---------------------------------------------------------------------------
// Onboarding (chapitre 3) : visites guidées (utilisateur, admin) et « Quoi de neuf ». Une ligne par compte et par visite :
// joueur (`player_id`) ou membre du staff (`user_id`), jamais les deux. Supprimées avec le compte (cascade).
// ---------------------------------------------------------------------------

export const TOUR_KINDS = ["user", "admin", "whats-new"] as const;
export type TourKind = (typeof TOUR_KINDS)[number];
/** in-progress : en cours (reprise automatique) ; paused : fermée (reprise depuis « Aide ») ; completed ; skipped : passée. */
export const TOUR_STATUSES = ["in-progress", "paused", "completed", "skipped"] as const;
export type TourStatus = (typeof TOUR_STATUSES)[number];

export const onboardingProgress = sqliteTable(
  "onboarding_progress",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").references(() => players.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    tour: text("tour", { enum: TOUR_KINDS }).notNull(),
    status: text("status", { enum: TOUR_STATUSES }).notNull(),
    // Dernière étape atteinte (identifiant stable, ex. « account-subscriptions ») et sa position : mesure de l'abandon.
    stepId: text("step_id").notNull().default(""),
    stepIndex: integer("step_index").notNull().default(0),
    stepCount: integer("step_count").notNull().default(0),
    // « desktop » ou « mobile » : appareil de la dernière étape (mesure seulement).
    device: text("device"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("onboarding_progress_subject_uq").on(sql`coalesce(${t.playerId}, '')`, sql`coalesce(${t.userId}, '')`, t.tour),
    index("onboarding_progress_tour_idx").on(t.tour, t.status),
  ],
);
export type OnboardingProgress = typeof onboardingProgress.$inferSelect;

// Ce que le compte a déjà vu (jeux et statuts, dernière release par jeu, fonctionnalités du site) : base du « Quoi de neuf ».
// `session_key` : empreinte de la session où la dernière vérification a eu lieu (une vérification par connexion).
export const onboardingSeen = sqliteTable(
  "onboarding_seen",
  {
    id: text("id").primaryKey(),
    playerId: text("player_id").references(() => players.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    // JSON (voir src/lib/onboarding/whats-new.ts).
    snapshot: text("snapshot").notNull(),
    sessionKey: text("session_key"),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("onboarding_seen_subject_uq").on(sql`coalesce(${t.playerId}, '')`, sql`coalesce(${t.userId}, '')`)],
);
export type OnboardingSeen = typeof onboardingSeen.$inferSelect;

// ---------------------------------------------------------------------------
// Agents IA (docs/agents.md, section 10)
// ---------------------------------------------------------------------------

export const AGENT_MESSAGE_ROLES = ["user", "assistant"] as const;
export const AGENT_ACTION_STATUSES = ["pending", "confirmed", "cancelled", "failed", "expired"] as const;

// Conversation d'un agent : exactement un propriétaire parmi player_id, user_id, visitor_id (SHA-256 hex du cookie anonyme,
// jamais la valeur du cookie). La suppression du compte emporte la conversation (cascade).
export const agentConversations = sqliteTable(
  "agent_conversations",
  {
    id: text("id").primaryKey(),
    agent: text("agent").notNull(),
    playerId: text("player_id").references(() => players.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    visitorId: text("visitor_id"),
    lang: text("lang", { enum: LOCALES }).notNull().default("fr"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("agent_conv_player_idx").on(t.agent, t.playerId),
    index("agent_conv_user_idx").on(t.agent, t.userId),
    index("agent_conv_visitor_idx").on(t.agent, t.visitorId),
    index("agent_conv_updated_idx").on(t.updatedAt),
  ],
);

export const agentMessages = sqliteTable(
  "agent_messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => agentConversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: AGENT_MESSAGE_ROLES }).notNull(),
    content: text("content").notNull(),
    // JSON : Source[] (réponses de l'assistant).
    sources: text("sources").notNull().default("[]"),
    // JSON : noms des outils appelés pendant le tour.
    tools: text("tools").notNull().default("[]"),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
    outcome: text("outcome"),
    // 1 (utile), -1 (pas utile) ou NULL.
    feedback: integer("feedback"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("agent_msg_conv_idx").on(t.conversationId, t.createdAt)],
);

// Consommation par agent et par jour UTC (« AAAA-MM-JJ ») : plafond de coût quotidien.
export const agentUsageDaily = sqliteTable(
  "agent_usage_daily",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    agent: text("agent").notNull(),
    day: text("day").notNull(),
    messages: integer("messages").notNull().default(0),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
  },
  (t) => [uniqueIndex("agent_usage_agent_day_uq").on(t.agent, t.day)],
);

// Actions préparées par le modèle (outils `confirm: true`), exécutées seulement après un clic humain.
export const agentPendingActions = sqliteTable(
  "agent_pending_actions",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => agentConversations.id, { onDelete: "cascade" }),
    agent: text("agent").notNull(),
    tool: text("tool").notNull(),
    // JSON : entrée validée de l'outil.
    input: text("input").notNull(),
    // JSON : ActionSummary affiché sur la carte.
    summary: text("summary").notNull(),
    status: text("status", { enum: AGENT_ACTION_STATUSES }).notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    // JSON : résumé court du résultat.
    result: text("result"),
  },
  (t) => [index("agent_action_conv_idx").on(t.conversationId)],
);

// ---------------------------------------------------------------------------
// Historique des modifications de l'admin (chantier agent-admin) : qui, quoi, quand, avant, après.
// Journal en AJOUT SEUL : des déclencheurs SQLite refusent toute modification et toute suppression (migration
// 0020_admin_history), et `src/lib/history` n'expose que l'ajout et la lecture. Distinct de `audit_log` (consultations
// de données personnelles, purgé après un an) : l'historique n'est jamais purgé.
// ---------------------------------------------------------------------------

export const HISTORY_ACTIONS = [
  "create",
  "update",
  "delete",
  "publish",
  "unpublish",
  "reorder",
  "import",
  "rotate_key",
  "status",
  "translate",
] as const;
export type HistoryAction = (typeof HISTORY_ACTIONS)[number];

export const HISTORY_RESOURCES = [
  "game",
  "page",
  "media",
  "release",
  "account",
  "github_link",
  "github_audit",
  "press",
  "achievement",
  "leaderboard",
  "crash_group",
  "crash_key",
  "loc_project",
  "loc_file",
  "loc_entry",
  "loc_memory",
  "subscription",
  "news",
] as const;
export type HistoryResource = (typeof HISTORY_RESOURCES)[number];

/** Canal de la modification : formulaire de l'admin, agent admin (après validation humaine), webhook, script. */
export const HISTORY_VIA = ["admin", "agent", "webhook", "script"] as const;
export type HistoryVia = (typeof HISTORY_VIA)[number];

export const adminHistory = sqliteTable(
  "admin_history",
  {
    id: text("id").primaryKey(),
    // Pas de clé étrangère : une suppression de compte ne doit ni effacer ni modifier l'historique (le nom est figé).
    // null = action système (webhook GitHub, script).
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    via: text("via", { enum: HISTORY_VIA }).notNull(),
    action: text("action", { enum: HISTORY_ACTIONS }).notNull(),
    resourceType: text("resource_type", { enum: HISTORY_RESOURCES }).notNull(),
    resourceId: text("resource_id").notNull(),
    // Libellé figé au moment de la modification (nom du jeu, slug de la page, nom du fichier…).
    resourceLabel: text("resource_label").notNull(),
    // JSON : champs modifiés (mise à jour) ou instantané complet (création, suppression). Jamais de secret.
    before: text("before"),
    after: text("after"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("admin_history_created_idx").on(t.createdAt),
    index("admin_history_resource_idx").on(t.resourceType, t.resourceId, t.createdAt),
    index("admin_history_actor_idx").on(t.actorId, t.createdAt),
  ],
);
export type AdminHistoryEntry = typeof adminHistory.$inferSelect;

// ---------------------------------------------------------------------------
// Chapitre 2 : audits des repos GitHub avant d'afficher un lien public. Table en ajout seul (des triggers SQLite refusent
// UPDATE et DELETE) : le statut d'un repo est celui de son dernier audit. Pas de clé étrangère vers `games` : un audit
// porte sur un repo, et survit à la suppression ou au changement de repo d'un jeu.
// ---------------------------------------------------------------------------

export const GITHUB_AUDIT_VERDICTS = ["accepte", "refuse"] as const;
export type GithubAuditVerdict = (typeof GITHUB_AUDIT_VERDICTS)[number];

export const GITHUB_AUDIT_REASONS = [
  "prive_ou_inaccessible",
  "secret",
  "licence_tierce",
  "collaborateur_sans_accord",
  "licence_absente",
  "faille",
] as const;
export type GithubAuditReasonCode = (typeof GITHUB_AUDIT_REASONS)[number];

// manuel : rapport d'audit complet saisi ou importé dans l'admin ; release : nouvel audit automatique à la publication d'une release.
export const GITHUB_AUDIT_TRIGGERS = ["manuel", "release"] as const;
export type GithubAuditTrigger = (typeof GITHUB_AUDIT_TRIGGERS)[number];

export const githubAudits = sqliteTable(
  "github_audits",
  {
    id: text("id").primaryKey(),
    // `owner/name` tel que saisi ; `repo_key` = minuscules, pour les recherches insensibles à la casse.
    repo: text("repo").notNull(),
    repoKey: text("repo_key").notNull(),
    verdict: text("verdict", { enum: GITHUB_AUDIT_VERDICTS }).notNull(),
    // JSON : [{ code: GithubAuditReasonCode, detail: string }]. Jamais la valeur d'un secret.
    reasons: text("reasons").notNull().default("[]"),
    // Rapport complet en Markdown (affiché dans l'admin uniquement, jamais en public).
    report: text("report").notNull().default(""),
    // Commit audité (HEAD de la branche par défaut, ou tag de la release).
    commitSha: text("commit_sha"),
    trigger: text("trigger", { enum: GITHUB_AUDIT_TRIGGERS }).notNull(),
    // Lien vers la carte Orqea du rapport, si elle existe.
    orqeaCardUrl: text("orqea_card_url"),
    // Compte staff qui a enregistré le rapport (null : audit automatique, ou compte supprimé).
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("github_audits_repo_created_idx").on(t.repoKey, t.createdAt)],
);
export type GithubAudit = typeof githubAudits.$inferSelect;
