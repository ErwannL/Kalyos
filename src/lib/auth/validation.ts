import { z } from "zod";
import { LOCALES, ROLES } from "@/db/schema";

export const MIN_PASSWORD_LENGTH = 12;

const email = z.string().trim().toLowerCase().pipe(z.email("Adresse e-mail invalide.").max(254));

// Connexion admin : adresse e-mail OU nom (les admins repris d'Ascendrya n'ont qu'un nom). `email` reste accepté.
const staffIdentifier = z.string().trim().toLowerCase().min(1, "Identifiant requis.").max(254);
export const loginSchema = z
  .object({
    login: staffIdentifier.optional(),
    email: staffIdentifier.optional(),
    password: z.string().min(1, "Mot de passe requis.").max(256),
  })
  .refine((d) => d.login !== undefined || d.email !== undefined, { message: "Identifiant requis.", path: ["login"] })
  .transform(({ login, email: mail, password }) => ({ identifier: (login ?? mail)!, password }));

export const createUserSchema = z.object({
  email,
  name: z.string().trim().min(1, "Nom requis.").max(100),
  role: z.enum(ROLES, { error: "Rôle invalide." }),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`)
    .max(256),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

/** Préférence de langue de l'interface d'admin. */
export const localeSchema = z.enum(LOCALES, { error: "Langue invalide." });
