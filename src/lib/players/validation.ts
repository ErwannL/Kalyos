import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";

/** Version du texte de confidentialité acceptée à l'inscription (à incrémenter si le texte change). */
export const CONSENT_VERSION = "2026-12-08";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const email = z.string().trim().toLowerCase().pipe(z.email("Adresse e-mail invalide.").max(254));
const displayName = z
  .string()
  .trim()
  .min(2, "Le pseudo doit contenir au moins 2 caractères.")
  .max(32, "Le pseudo ne peut pas dépasser 32 caractères.")
  .regex(/^[^\u0000-\u001f\u007f]+$/, "Le pseudo contient des caractères interdits.");

export const registerSchema = z.object({
  email,
  displayName,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`)
    .max(256, "Mot de passe trop long."),
  // Consentement explicite : la case doit être cochée (valeur « on » d'un formulaire, ou true en JSON).
  consent: z.union([z.literal("on"), z.literal(true)], {
    error: "Vous devez accepter la politique de confidentialité pour créer un compte.",
  }),
});

export const playerLoginSchema = z.object({
  email,
  password: z.string().min(1, "Mot de passe requis.").max(256),
});

export const apiLoginSchema = playerLoginSchema.extend({
  game: z.string().trim().min(1, "Jeu requis.").max(100),
});

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Mot de passe requis.").max(256),
});
