import { z } from "zod";
import { GAME_STATUSES } from "@/db/schema";
import { githubRepoSchema } from "@/lib/github/repo";

/** Slugs qui entrent en collision avec des routes existantes de l'application. */
export const RESERVED_PAGE_SLUGS = ["admin", "api", "jeux", "media", "presse"];

const slug = z
  .string()
  .trim()
  .min(1, "Slug requis.")
  .max(64, "Slug trop long (64 caractères maximum).")
  .regex(/^[a-z0-9-]+$/, "Slug invalide : lettres minuscules, chiffres et tirets uniquement.");

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Couleur invalide : format #rrggbb attendu.")
  .transform((c) => c.toLowerCase());

// Champ optionnel : chaîne vide -> null ; sinon URL https uniquement.
const httpsUrl = z
  .string()
  .trim()
  .max(500, "URL trop longue.")
  .transform((v) => (v === "" ? null : v))
  .pipe(
    z
      .string()
      .refine((v) => {
        try {
          const u = new URL(v);
          return u.protocol === "https:" && u.hostname !== "";
        } catch {
          return false;
        }
      }, "URL invalide : une adresse https:// est attendue.")
      .nullable(),
  );

const optionalId = z
  .string()
  .trim()
  .max(64)
  .transform((v) => (v === "" ? null : v))
  .nullable();

// Les cases à cocher HTML envoient "on" ou rien.
const checkbox = z.unknown().default(null).transform((v) => v === "on" || v === "true" || v === true);

export const gameSchema = z.object({
  id: optionalId.optional().transform((v) => v ?? null),
  slug,
  name: z.string().trim().min(1, "Nom requis.").max(100, "Nom trop long."),
  pitch: z.string().trim().min(1, "Accroche requise.").max(300, "Accroche trop longue."),
  description: z.string().max(20_000, "Description trop longue.").default(""),
  status: z.enum(GAME_STATUSES, { error: "Statut invalide." }),
  genre: z.string().trim().min(1, "Genre requis.").max(60, "Genre trop long."),
  accentColor: hexColor,
  externalUrl: httpsUrl.default(null),
  githubRepo: githubRepoSchema.default(null),
  // Jamais activé par défaut ; saveGame exige en plus un audit accepté pour ce repo.
  githubLinkPublic: checkbox,
  coverMediaId: optionalId.default(null),
  placeholder: checkbox,
  published: checkbox,
  // Vide : à l'accueil.
  folderId: optionalId.default(null),
});
export type GameInput = z.infer<typeof gameSchema>;

export const folderSchema = z.object({
  id: optionalId.optional().transform((v) => v ?? null),
  name: z.string().trim().min(1, "Nom requis.").max(60, "Nom trop long."),
  parentId: optionalId.default(null),
  gameId: optionalId.default(null),
});
export type FolderInput = z.infer<typeof folderSchema>;

export const pageSchema = z.object({
  id: optionalId.optional().transform((v) => v ?? null),
  slug: slug.refine((s) => !RESERVED_PAGE_SLUGS.includes(s), "Ce slug est réservé."),
  title: z.string().trim().min(1, "Titre requis.").max(150, "Titre trop long."),
  body: z.string().max(100_000, "Contenu trop long.").default(""),
  published: checkbox,
});
export type PageInput = z.infer<typeof pageSchema>;

export const idSchema = z.string().trim().min(1).max(64);

export const mediaAltSchema = z.string().trim().min(1, "Texte alternatif requis.").max(300, "Texte alternatif trop long.");

// Espace presse : textes Markdown et sélections (cases à cocher envoyant plusieurs valeurs sous le même nom).
const idList = z.array(z.string().trim().min(1).max(64)).max(100, "Trop d'éléments sélectionnés.").transform((a) => [...new Set(a)]);
export const pressSchema = z.object({
  studioText: z.string().max(10_000, "Présentation trop longue.").default(""),
  contact: z.string().max(2_000, "Contact trop long.").default(""),
  mediaIds: idList.default([]),
  gameIds: idList.default([]),
});
export type PressInput = z.infer<typeof pressSchema>;
