import { z } from "zod";
import { ApiError } from "@/lib/api/v1";
import { DEFAULT_SCORE_MAX, DEFAULT_SCORE_MIN, LEADERBOARD_ORDERS, SAVE_SLOTS } from "@/db/schema";

export const KEY_PATTERN = /^[a-z0-9_.-]{1,64}$/;
export const keySchema = z.string().regex(KEY_PATTERN, "Clé invalide : 1 à 64 caractères parmi a-z, 0-9, _, . et -.");

/** Emplacement de sauvegarde (segment d'URL) : entier de 0 à 9. */
export const slotSchema = z
  .string()
  .regex(/^\d{1,2}$/, "Emplacement invalide.")
  .transform(Number)
  .refine((n) => n >= 0 && n < SAVE_SLOTS, `Emplacement invalide : 0 à ${SAVE_SLOTS - 1}.`);

export const putSaveSchema = z.object({
  // Toute valeur JSON (la taille est vérifiée sur la sérialisation).
  data: z.unknown().refine((v) => v !== undefined, "Champ « data » requis."),
  // Version attendue : celle que le client a lue (0 pour un emplacement vide).
  version: z.number("Champ « version » requis.").int("Version invalide.").min(0, "Version invalide.").max(Number.MAX_SAFE_INTEGER),
});

export const submitScoreSchema = z.object({
  score: z.number("Champ « score » requis.").int("Le score doit être un entier.").min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
});

export const leaderboardQuerySchema = z.object({
  limit: z
    .string()
    .regex(/^\d{1,3}$/, "Paramètre « limit » invalide.")
    .transform(Number)
    .refine((n) => n >= 1 && n <= 100, "« limit » doit être compris entre 1 et 100.")
    .optional(),
  around_me: z.enum(["true", "false", "1", "0"], "« around_me » doit être true ou false.").optional(),
});

// --- Admin -----------------------------------------------------------------

export const achievementSchema = z.object({
  id: z.string().trim().max(100).default(""),
  key: keySchema,
  name: z.string().trim().min(1, "Nom requis.").max(100, "Nom trop long (100 caractères maximum)."),
  description: z.string().trim().max(500, "Description trop longue (500 caractères maximum).").default(""),
  hidden: z.preprocess((v) => v === "on" || v === true, z.boolean()),
});

function scoreBound(label: string, fallback: number) {
  return z.preprocess(
    (v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? fallback : typeof v === "string" ? Number(v) : v),
    z.number(`${label} : nombre entier requis.`).int(`${label} : nombre entier requis.`).min(Number.MIN_SAFE_INTEGER, `${label} : valeur trop grande.`).max(Number.MAX_SAFE_INTEGER, `${label} : valeur trop grande.`),
  );
}

export const leaderboardSchema = z.object({
  id: z.string().trim().max(100).default(""),
  key: keySchema,
  name: z.string().trim().min(1, "Nom requis.").max(100, "Nom trop long (100 caractères maximum)."),
  order: z.enum(LEADERBOARD_ORDERS, "Ordre invalide : desc ou asc."),
  // Bornes incluses ; champ vide = valeur par défaut sûre (0 et 1e9).
  minScore: scoreBound("Score minimum", DEFAULT_SCORE_MIN),
  maxScore: scoreBound("Score maximum", DEFAULT_SCORE_MAX),
}).refine((v) => v.minScore <= v.maxScore, { message: "Le score minimum doit être inférieur ou égal au maximum.", path: ["maxScore"] });

export type AchievementInput = z.infer<typeof achievementSchema>;
export type LeaderboardInput = z.infer<typeof leaderboardSchema>;

/** Valide un segment d'URL avec un schéma zod ; 400 `invalid_request` sinon. */
export function parseParam<T>(schema: z.ZodType<T>, value: string): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError(400, "invalid_request", r.error.issues[0]?.message ?? "Paramètre invalide.");
  return r.data;
}
