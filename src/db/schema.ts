import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const ROLES = ["owner", "editor"] as const;
export type Role = (typeof ROLES)[number];

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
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

export const GAME_STATUSES = ["en-cours", "en-projet"] as const;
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

export type Game = typeof games.$inferSelect;
export type Release = typeof releases.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type Media = typeof media.$inferSelect;

// ---------------------------------------------------------------------------
// Plateforme joueurs (carte 202) : comptes Kalyos des joueurs, séparés du staff (`users`).
// ---------------------------------------------------------------------------

export const players = sqliteTable("players", {
  id: text("id").primaryKey(),
  // Normalisé (trim + minuscules) : l'unicité est donc insensible à la casse.
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // Version du texte de confidentialité acceptée, et date du consentement (RGPD).
  consentVersion: text("consent_version").notNull(),
  consentAt: integer("consent_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
});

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
    storageKey: text("storage_key").notNull(),
    archiveSize: integer("archive_size").notNull(),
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
    consentTextVersion: text("consent_text_version").notNull(),
    consentAt: integer("consent_at", { mode: "timestamp_ms" }).notNull(),
    // SHA-256 (hex) des jetons ; les jetons eux-mêmes ne sont jamais stockés.
    confirmTokenHash: text("confirm_token_hash").notNull(),
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    unsubscribeTokenHash: text("unsubscribe_token_hash").notNull(),
    // Origine du formulaire : « accueil » ou « jeu ».
    source: text("source").notNull(),
    // Sert aussi de base à l'expiration du jeton de confirmation (7 jours), remis à jour à chaque nouvel envoi.
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    // NULL étant distinct en SQLite, la newsletter (game_id null) est ramenée à '' pour l'unicité.
    uniqueIndex("subscriptions_email_game_uq").on(t.email, sql`coalesce(${t.gameId}, '')`),
    uniqueIndex("subscriptions_confirm_hash_uq").on(t.confirmTokenHash),
    uniqueIndex("subscriptions_unsub_hash_uq").on(t.unsubscribeTokenHash),
    index("subscriptions_game_idx").on(t.gameId),
  ],
);
export type Subscription = typeof subscriptions.$inferSelect;
