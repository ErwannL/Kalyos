import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/validation";

/** Version du texte de confidentialité acceptée à l'inscription (à incrémenter si le texte change). */
export const CONSENT_VERSION = "2026-12-08";

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const email = z.string().trim().toLowerCase().pipe(z.email("Adresse e-mail invalide.").max(254));
/**
 * Pseudo de connexion du compte unique : même règle qu'Ascendrya (3 à 20 caractères parmi lettres, chiffres, _ et -).
 * Les pseudos `joueurNNNNNN` sont réservés aux invités d'Ascendrya. La casse est conservée ; l'unicité l'ignore.
 */
export const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;
export const RESERVED_USERNAME_RE = /^joueur\d{6}$/i;
export const usernameSchema = z
  .string()
  .trim()
  .regex(USERNAME_RE, "Le pseudo doit contenir 3 à 20 caractères : lettres, chiffres, _ ou -.")
  .refine((u) => !RESERVED_USERNAME_RE.test(u), "Ce pseudo est réservé.");

export const registerSchema = z.object({
  email,
  username: usernameSchema,
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`)
    .max(256, "Mot de passe trop long."),
  // Consentement explicite : la case doit être cochée (valeur « on » d'un formulaire, ou true en JSON).
  consent: z.union([z.literal("on"), z.literal(true)], {
    error: "Vous devez accepter la politique de confidentialité pour créer un compte.",
  }),
});

/** Identifiant de connexion : e-mail (contient « @ ») ou pseudo (sans casse). Normalisé en minuscules. */
export const loginIdentifier = z.string().trim().toLowerCase().min(1, "Identifiant requis.").max(254);

export const playerLoginSchema = z.object({
  login: loginIdentifier,
  password: z.string().min(1, "Mot de passe requis.").max(256),
});

/** API v1 : `login` (e-mail ou pseudo) ; `email` reste accepté pour les clients existants. */
export const apiLoginSchema = z
  .object({
    login: loginIdentifier.optional(),
    email: loginIdentifier.optional(),
    password: z.string().min(1, "Mot de passe requis.").max(256),
    game: z.string().trim().min(1, "Jeu requis.").max(100),
  })
  .refine((d) => d.login !== undefined || d.email !== undefined, { message: "Identifiant requis.", path: ["login"] })
  .transform(({ login, email, ...rest }) => ({ ...rest, login: (login ?? email)! }));

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Mot de passe requis.").max(256),
});
